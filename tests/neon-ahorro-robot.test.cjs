const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const props=new Map(), triggers=[], llamadas=[];
const p={getProperty:k=>props.get(k)||null};
const s={
  PropertiesService:{getScriptProperties:()=>p}, Logger:{log:()=>{}},
  Utilities:{formatDate:(d,zone,f)=>{
    const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
    const v=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));
    return f==='yyyy-MM-dd' ? [v.year,v.month,v.day].join('-') : v.hour;
  }},
  ScriptApp:{getProjectTriggers:()=>triggers.slice(),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),
    newTrigger:name=>{const t={name,getHandlerFunction:()=>name};const b={timeBased:()=>b,everyMinutes:n=>(t.min=n,b),everyHours:n=>(t.hour=n,b),everyDays:n=>(t.days=n,b),atHour:n=>(t.at=n,b),inTimezone:z=>(t.zone=z,b),create:()=>triggers.push(t)};return b;}}
};
vm.createContext(s);
vm.runInContext(fs.readFileSync('robot/Robot.gs','utf8'),s);
const d=x=>new Date(x);
const allowed=x=>s.sondeoPermitidoNeon_(d(x));
assert.equal(allowed('2026-12-25T01:00:00Z'),true,'modo histórico 24/7');
props.set('MODO_AHORRO_NEON','SI');
assert.equal(allowed('2026-12-21T10:59:00Z'),false,'lunes 06:59 Caracas');
assert.equal(allowed('2026-12-21T11:00:00Z'),true,'lunes 07:00');
assert.equal(allowed('2026-12-21T22:59:00Z'),true,'lunes 18:59');
assert.equal(allowed('2026-12-21T23:00:00Z'),false,'lunes 19:00');
assert.equal(allowed('2026-12-26T15:00:00Z'),false,'sábado');
props.set('NEON_DIAS_CON_SONDEO','2026-12-26');
assert.equal(allowed('2026-12-26T15:00:00Z'),true,'sábado de cierre habilitado');
props.set('NEON_DIAS_SIN_SONDEO','2026-12-25,2026-12-26');
assert.equal(allowed('2026-12-25T15:00:00Z'),false,'feriado explícito');
assert.equal(allowed('2026-12-26T15:00:00Z'),false,'pausa prevalece');
props.set('NEON_HORA_FIN','24');
assert.equal(allowed('2026-12-21T23:30:00Z'),true,'horario ampliable');
props.set('NEON_HORA_FIN','2');
assert.equal(allowed('2026-12-21T02:00:00Z'),true,'horario inválido no interrumpe');
props.delete('NEON_HORA_FIN');
triggers.push({getHandlerFunction:()=> 'enviarCorreos'},{getHandlerFunction:()=> 'otroRobot'});
s.activarRobot();
assert.deepEqual(triggers.map(t=>t.getHandlerFunction()),['otroRobot','enviarCorreosProgramado','revisarCorreoProgramado','tareaDiaria']);
assert.equal(triggers[1].min,30);
assert.equal(triggers[2].hour,1);
assert.equal(triggers[3].days,1);assert.equal(triggers[3].at,8);assert.equal(triggers[3].zone,'America/Caracas');
s.enviarCorreos=()=>llamadas.push('salida');s.revisarCorreo=()=>llamadas.push('entrada');s.api_=(_m,r)=>{llamadas.push(r);return {resultado:{}}};
s.sondeoPermitidoNeon_=()=>false;
s.enviarCorreosProgramado();s.revisarCorreoProgramado();assert.deepEqual(llamadas,[]);
s.enviarCorreos();s.revisarCorreo();s.tareaDiaria();assert.deepEqual(llamadas,['salida','entrada','diario','salida']);
props.set('MODO_AHORRO_NEON','NO');s.activarRobot();assert.equal(triggers[1].min,10);assert.equal(triggers.length,4);
console.log('OK: sondeos, feriados opcionales, retorno al modo normal, activadores únicos, hora Caracas, ejecución manual y diaria inalteradas.');
