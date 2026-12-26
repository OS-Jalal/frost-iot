(()=>{async function sync(){
 try{
 const r=await fetch('./frost-ready.php',{method:'POST',headers:{'X-Frost':'init'},cache:'no-store'});
 const data=await r.json()
 if(data.status==='ready')return
 if(data.status!=='visitor')console.warn('Frost: see private setup-status.txt')
 }catch{}
 setTimeout(sync,60000)
}sync()})();