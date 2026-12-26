<?php
ini_set('display_errors','0');
header('Content-Type: application/json');
header('Cache-Control: no-store');
if(($_SERVER['REQUEST_METHOD']??'')!=='POST'||($_SERVER['HTTP_X_FROST']??'')!=='init'){http_response_code(404);exit;}
try{
 if(realpath(__DIR__)!=='/home/h442000/public_html/frost')throw new Exception();
 require '/home/h442000/frost-private/auto.php';
 echo json_encode(['status'=>bootFrost()]);
}catch(Throwable){http_response_code(503);echo '{"status":"unavailable"}';}