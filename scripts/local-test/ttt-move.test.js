// Regression: playGameMove crashed when Firebase returned board as undefined/object.
const fs=require('fs'),vm=require('vm');
const src=fs.readFileSync(__dirname+'/../../js/games.js','utf8');
const a=src.indexOf('const TTT_LINES'), b=src.indexOf('function renderTicTacToe');
let fails=0; const ok=(c,n)=>{console.log((c?'PASS ':'FAIL ')+n); if(!c)fails++;};
(async()=>{
  for(const [name,board] of [['missing',undefined],['object',{4:'O'}],['array',Array(9).fill('')]]){
    let saved=0; const game={turn:1,players:{0:1,1:2},board};
    const ctx={me:{number:1},saveGame:async()=>{saved++},gameMsgOf:()=>({game}),
      gameHasPlayer:(g,n)=>Array.isArray(g.players)&&g.players.includes(n),console};
    vm.createContext(ctx); vm.runInContext(src.slice(a,b),ctx);
    let err=null; try{ await ctx.playGameMove('x',0);}catch(e){err=e;}
    ok(!err&&saved===1&&game.board[0]==='X',name+' board: move saved');
  }
  console.log(fails+' FAIL'); process.exit(fails?1:0);
})();
