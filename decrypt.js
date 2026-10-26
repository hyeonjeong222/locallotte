async function unlockNaver(buffer,market){
 const signature=new Uint8Array(buffer,0,Math.min(8,buffer.byteLength));
 const encrypted=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((v,i)=>signature[i]===v);
 if(!encrypted)return buffer;
 if(market!==0)throw Error('이 파일은 암호가 설정되어 있습니다. 네이버 파일 등록란을 확인해 주세요.');
 try{
  const workbook=await XlsxPopulate.fromDataAsync(buffer,{password:'0000'});
  return await workbook.outputAsync({type:'uint8array',password:undefined});
 }catch{
  throw Error('네이버 파일을 기본 비밀번호 0000으로 열지 못했습니다. 비밀번호와 .xlsx 형식을 확인해 주세요.');
 }
}
