<?php
declare(strict_types=1);
namespace Frost;

final class Bale
{
    public function __construct(private string $token)
    {
        if (!preg_match('/^\d+:[\w-]+$/D', $token)) throw new \RuntimeException('Bale token is not configured');
    }

    /** Secret path component for the webhook, derived so it is never stored separately. */
    public function hookKey(): string { return hash_hmac('sha256', 'frost-webhook-v2', $this->token); }

    public function call(string $method, array $data = []): mixed
    {
        $h = curl_init('https://tapi.bale.ai/bot' . $this->token . '/' . $method);
        curl_setopt_array($h, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 18,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_POSTFIELDS => $data,
        ]);
        \use_system_ca($h);
        $body = curl_exec($h);
        $json = is_string($body) ? json_decode($body, true) : null;
        if (empty($json['ok'])) throw new \RuntimeException("Bale $method failed");
        return $json['result'];
    }

    public function send(int $chat, string $text, ?string $png = null): void
    {
        if ($png !== null) {
            $this->call('sendPhoto', ['chat_id' => $chat, 'caption' => $text,
                'photo' => new \CURLStringFile($png, 'graph.png', 'image/png')]);
            return;
        }
        $this->call('sendMessage', ['chat_id' => $chat, 'text' => $text, 'reply_markup' =>
            json_encode(['keyboard' => Bot::keyboard(), 'resize_keyboard' => true], JSON_UNESCAPED_UNICODE)]);
    }
}
