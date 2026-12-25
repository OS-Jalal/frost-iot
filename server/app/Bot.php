<?php
declare(strict_types=1);
namespace Frost;

/** Bale bot commands and the delivery queue. */
final class Bot
{
    private const BUTTONS = [
        'وضعیت' => 'status', 'گزارش ۲۰ دقیقه' => 'report', 'گراف' => 'graph', 'سلامت سیستم' => 'health',
        'محدوده' => 'range', 'راهنما' => 'help', 'دریافت هشدارها' => 'start', 'قطع هشدارها' => 'stop',
    ];
    private const MAX_ATTEMPTS = 30;

    /** @var callable(int,string,?string):void */
    private $send;

    public function __construct(private Db $db, private array $config, callable $send) { $this->send = $send; }

    public static function keyboard(): array
    {
        return array_chunk(array_map(fn ($t) => ['text' => $t], array_keys(self::BUTTONS)), 2);
    }

    public function command(int $chat, string $text, int $now): void
    {
        $words = preg_split('/\s+/', trim($text)) ?: [''];
        $cmd = self::BUTTONS[trim($text)] ?? strtolower(ltrim(explode('@', $words[0])[0], '/'));
        $code = (string) ($this->config['bot_code'] ?? '');
        $known = (bool) $this->db->value('select 1 from subscribers where chat_id = ?', [$chat]);
        if ($cmd === 'start') {
            if ($code !== '' && !$known && !hash_equals($code, $words[1] ?? '')) {
                $this->reply($chat, 'برای عضویت کد دسترسی لازم است: /start CODE');
                return;
            }
            $this->db->run('insert or ignore into subscribers(chat_id) values (?)', [$chat]);
            $this->reply($chat, "هشدارها فعال شد.\n" . $this->help());
            return;
        }
        if ($cmd === 'stop') {
            $this->db->run('delete from subscribers where chat_id = ?', [$chat]);
            $this->db->run('delete from outbox where chat_id = ?', [$chat]);
            $this->reply($chat, 'ارسال خودکار متوقف شد.');
            return;
        }
        if ($code !== '' && !$known) { $this->reply($chat, 'ابتدا با کد دسترسی عضو شوید: /start CODE'); return; }
        $s = Settings::all($this->db);
        match ($cmd) {
            'status', 'live' => $this->reply($chat, self::status($this->db, $s, $now)),
            'report' => $this->reply($chat, self::report($this->db, $s, $now)),
            'graph' => $this->reply($chat, 'دمای سه ساعت اخیر', Graph::png($this->db, $s, $now)),
            'health' => $this->reply($chat, $this->health($now)),
            'range' => $this->reply($chat, "محدوده {$s['low']} تا {$s['high']} درجه · بحرانی بیش از {$s['critical_margin']} درجه خارج از محدوده"),
            default => $this->reply($chat, $this->help()),
        };
    }

    public function flush(int $now): void
    {
        $this->db->run('delete from outbox where attempts >= ? or created < ?', [self::MAX_ATTEMPTS, $now - 86400]);
        foreach ($this->db->all('select * from outbox order by id limit 40') as $m) {
            try {
                if (str_starts_with($m['body'], 'graph:')) {
                    $at = (int) substr($m['body'], 6);
                    ($this->send)((int) $m['chat_id'], 'دمای سه ساعت اخیر',
                        Graph::png($this->db, Settings::all($this->db), $at));
                } else {
                    ($this->send)((int) $m['chat_id'], $m['body'], null);
                }
                $this->db->run('delete from outbox where id = ?', [$m['id']]);
            } catch (\Throwable) {
                $this->db->run('update outbox set attempts = attempts + 1 where id = ?', [$m['id']]);
            }
        }
    }

    /** The scheduled 20-minute report at minutes 10, 30 and 50, once per slot. */
    public static function schedule(Db $db, int $now): void
    {
        $s = Settings::all($db);
        $slot = intdiv($now, 300) * 300;
        if (!$s['periodic_report'] || !in_array(date('i', $slot), ['10', '30', '50'], true)) return;
        $db->tx(function () use ($db, $s, $slot, $now) {
            if ($db->get('report_slot', 0) === $slot) return;
            $db->put('report_slot', $slot);
            foreach ([self::report($db, $s, $now), "graph:$now"] as $body) {
                $db->run('insert into outbox(chat_id, body, created) select chat_id, ?, ? from subscribers', [$body, $now]);
            }
        });
    }

    private function reply(int $chat, string $text, ?string $png = null): void { ($this->send)($chat, $text, $png); }

    private function help(): string
    {
        $lines = ['فراست'];
        foreach (self::BUTTONS as $label => $cmd) $lines[] = "/$cmd   $label";
        return implode("\n", $lines);
    }

    private static function deg(?float $t): string { return $t === null ? '—' : number_format($t, 2) . '°C'; }

    private static function status(Db $db, array $s, int $now): string
    {
        $today = strtotime('today', $now);
        $series = Analysis::series($db->samples($today - 86400, $now), $s);
        if (!$series) return 'هنوز نمونه‌ای ذخیره نشده است.';
        $last = $series[count($series) - 1];
        $st = Analysis::stats($series, $today, $now, $s);
        $age = $now - $last['ts'];
        $level = $last['t'] > $s['high'] ? 'بالا' : ($last['t'] < $s['low'] ? 'پایین' : 'عادی');
        return implode("\n", [
            $age > Alerts::FRESH ? 'قطع ارسال داده · ' . intdiv($age, 60) . ' دقیقه پیش — آخرین ثبت' : 'دمای کابین',
            self::deg($last['t']) . ($age > Alerts::FRESH ? '' : " · $level"),
            'امروز: کمینه ' . self::deg($st['min']) . ' · بیشینه ' . self::deg($st['max']),
            $st['kwh'] === null ? 'برق تخمینی در دسترس نیست' : 'برق تخمینی امروز ' . number_format($st['kwh'], 3) . ' kWh',
            'زمان ثبت ' . date('Y-m-d H:i', $last['ts']),
        ]);
    }

    private static function report(Db $db, array $s, int $now): string
    {
        $from = $now - 1200;
        $series = Analysis::series($db->samples($from - Analysis::GAP, $now), $s);
        $st = Analysis::stats($series, $from, $now, $s);
        $coverage = min(100, (int) round($st['observed'] / 12));
        return implode("\n", [
            'گزارش ۲۰ دقیقه‌ای | ' . date('H:i', $from) . ' تا ' . date('H:i', $now),
            "{$st['samples']} خوانش · پوشش $coverage٪",
            'میانگین ' . self::deg($st['avg']) . ' · کمینه ' . self::deg($st['min']) . ' · بیشینه ' . self::deg($st['max']),
        ]);
    }

    private function health(int $now): string
    {
        $r = $this->db->one('select count(*) total, coalesce(sum(ok), 0) ok, max(ts) last from runs where ts > ?', [$now - 86400]);
        if (!$r['total']) return 'در انتظار اولین بررسی';
        return "پایش ۲۴ ساعت: {$r['ok']} موفق از {$r['total']}\nآخرین اجرا " . date('H:i', (int) $r['last']);
    }
}
