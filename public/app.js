const dialog=document.querySelector('#campaignDialog');
document.querySelector('#newCampaign').addEventListener('click',()=>dialog.showModal());
document.querySelector('#connectBtn').addEventListener('click',()=>alert('WhatsApp connection setup will be enabled after Meta Business Platform credentials and webhook configuration are added.'));
document.querySelector('#csvFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const t=await f.text();const rows=t.split(/\r?\n/).filter(Boolean);document.querySelector('#importStatus').textContent=`Selected ${f.name}: ${Math.max(0,rows.length-1)} data rows detected. This is a local preview only; contacts have not been uploaded.`;});
