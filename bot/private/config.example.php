<?php
// Copy to config.php and fill in your own values. Keep this folder outside the web root.
return [
    // Bale bot token (the BALE_TOKEN environment variable wins over this)
    'bale_token' => 'BALE_BOT_TOKEN',

    // Public HTTPS address of the folder that holds frost-hook.php
    'site_url' => 'https://example.com/',

    // Device API. {id} and {input} are filled in by the bot; see the README for the expected JSON.
    'device_id' => '1',
    'latest_url' => 'https://example.com/latest.php?id={id}',
    'history_url' => 'https://example.com/history.php?id={id}&rows=5&in={input}',
];
