// Only fixed, actionable error messages leave the server. Provider messages may
// contain request contents or credentials, so they are used for classification only.
export async function providerError(response){
 let code='',message='';
 try{const data=await response.json();code=String(data?.error?.code||'').toLowerCase();message=String(data?.error?.message||'').toLowerCase();}catch{}
 const status=response.status;
 if(status===429)return {status:429,errorCode:'AI_RATE_LIMIT',error:'Penyedia AI sedang membatasi permintaan. Coba lagi nanti; perintah sederhana tetap dapat dipakai.'};
 if(status===401)return {status:503,errorCode:'AI_KEY_INVALID',error:'API key penyedia AI ditolak. Periksa key pada environment Functions Netlify, lalu deploy ulang.'};
 if(status===403)return {status:503,errorCode:'AI_MODEL_PERMISSION',error:'Akses ke model AI ditolak. Periksa izin model pada proyek atau organisasi penyedia AI.'};
 if(status===404||/model_not_found|model_decommissioned/.test(code))return {status:503,errorCode:'AI_MODEL_UNAVAILABLE',error:'Model AI tidak ditemukan atau tidak tersedia. Periksa nama model di pengaturan Netlify.'};
 if([400,422].includes(status)){
  if(/json_validate_failed|failed_generation/.test(code))return {status:502,errorCode:'AI_OUTPUT_INVALID',error:'AI belum menghasilkan jawaban dalam format yang valid. Gunakan perintah langsung atau coba lagi.'};
  if(/schema|response_format|reasoning_effort|unsupported/.test(message))return {status:502,errorCode:'AI_REQUEST_FORMAT',error:'Format permintaan AI ditolak oleh model. Perintah lokal tetap dapat digunakan; periksa kompatibilitas model dan format keluaran.'};
  return {status:502,errorCode:'AI_REQUEST_INVALID',error:'Penyedia AI menolak format permintaan. Ini belum memastikan API key bermasalah; perintah lokal tetap tersedia.'};
 }
 return {status:502,errorCode:'AI_PROVIDER_UNAVAILABLE',error:'AI belum dapat memproses pesan. Periksa konfigurasi/koneksi, atau gunakan perintah sederhana.'};
}
