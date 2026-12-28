import { spawn } from 'node:child_process';
const args=process.argv.slice(2);const get=(k,def)=>args.includes(k)?args[args.indexOf(k)+1]:def;
const child=spawn('./target/debug/ular-tangga-v3',[],{stdio:'inherit',env:{...process.env,BIND:get('--host','127.0.0.1')+':'+get('--port','3000')}});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig));child.on('exit',code=>process.exit(code??0));
