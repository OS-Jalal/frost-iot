<?php
declare(strict_types=1);
namespace Frost;

/** Three hour temperature chart for the bot. Labels are ASCII because GD cannot shape Persian. */
final class Graph
{
    public static function png(Db $db, array $s, int $now): string
    {
        $from = $now - 10800;
        $series = array_values(array_filter(
            Analysis::series($db->samples($from, $now), $s), fn ($p) => $p['ts'] >= $from));
        $temps = array_column($series, 't');
        $lo = floor(min([$s['low'] - 2, ...$temps]));
        $hi = ceil(max([$s['high'] + 2, ...$temps]));

        $im = imagecreatetruecolor(960, 480);
        imagefill($im, 0, 0, 0x0b192c);
        $x = fn (int $ts) => (int) round(55 + 870 * ($ts - $from) / 10800);
        $y = fn (float $t) => (int) round(422 - 342 * ($t - $lo) / ($hi - $lo));
        imagestring($im, 5, 52, 15, 'FROST  3H  ' . date('Y-m-d H:i', $now) . ' Tehran', 0xc6def5);
        imagestring($im, 5, 52, 46, 'Measured C', 0x41caff);
        imagestring($im, 5, 215, 46, 'Estimated cooling', 0x82aed2);

        $pairs = [];
        for ($i = 1; $i < count($series); $i++) {
            [$a, $b] = [$series[$i - 1], $series[$i]];
            if ($b['ts'] - $a['ts'] <= Analysis::GAP) $pairs[] = [$a, $b];
        }
        foreach ($pairs as [$a, $b]) {
            if ($a['on']) imagefilledrectangle($im, $x($a['ts']), 80, $x($b['ts']), 422, 0x204470);
        }
        for ($i = 0; $i <= 5; $i++) {
            $t = $lo + $i * ($hi - $lo) / 5;
            imageline($im, 55, $y($t), 925, $y($t), 0x334965);
            imagestring($im, 5, 6, $y($t) - 8, (string) round($t, 1), 0xc6def5);
        }
        for ($i = 0; $i <= 6; $i++) {
            $at = $from + 1800 * $i;
            imagestring($im, 5, $x($at) - 20, 440, date('H:i', $at), 0xc6def5);
        }
        foreach ([$s['low'], $s['high']] as $limit) imageline($im, 55, $y($limit), 925, $y($limit), 0xfb7373);
        imagesetthickness($im, 3);
        foreach ($pairs as [$a, $b]) imageline($im, $x($a['ts']), $y($a['t']), $x($b['ts']), $y($b['t']), 0x41caff);
        if (!$series) imagestring($im, 5, 390, 234, 'No recent samples', 0xc6def5);
        ob_start();
        imagepng($im);
        return (string) ob_get_clean();
    }
}
