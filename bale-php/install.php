<?php
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require __DIR__.'/lib.php';
$step='PHP 8.1+, curl, gd';
try{
 if(PHP_VERSION_ID<80100||!extension_loaded('gd')||!extension_loaded('curl'))throw new Exception();
 $step='private storage';stateFile('users',fn($s)=>count($s));
 $step='token.txt or BALE_TOKEN';token();
 $step='Bale getMe';bale('getMe');
 $step='HTTPS webhook reachability';if((httpCall(hookURL())['frost']??'')!=='1112')throw new Exception();
 $step='Hiva';saveRows([...archive(),latest()]);
 $step='existing webhook';$old=bale('getWebhookInfo')['url']??'';
 if($old&&$old!==hookURL()&&!in_array('--replace',$argv,true))exit("Another webhook is active. To switch, run install.php --replace\n");
 $step='webhook registration';if($old!==hookURL()&&!bale('setWebhook',['url'=>hookURL()]))throw new Exception();
 $step='verification';if((bale('getWebhookInfo')['url']??'')!==hookURL())throw new Exception();
 echo "Ready. Schedule cron.php every five minutes and send /start.\n";
}catch(Throwable){fwrite(STDERR,"Setup failed at $step\n");exit(1);}