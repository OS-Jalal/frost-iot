<?php
// Copy to config.php and fill in. config.php is ignored by git.
return [
    // Private Hiva credentials. With hiva_jwt set, customers sign in with their Hiva account.
    // HIVA_USR is one account name whose device numbers are suggested to the admin.
    'hiva_usr' => '',
    'hiva_jwt' => '',
    'device_id'  => '1112',
    'site_url'   => 'https://example.com',
    // At least 16 random characters. Needed once, to create the first admin in the browser.
    'setup_key'  => '',
    // Leave empty to run without the bot. BALE_TOKEN in the environment wins.
    'bale_token' => '',
    // When set, the bot requires "/start CODE".
    'bot_code'   => '',
];
