'use strict';
const assert = require('node:assert/strict');

// Only for the 28 Dec campaign. A new shop build requires a separate review.
module.exports = function disableShop(js) {
  const unique = needle => assert.equal(js.split(needle).length, 2, 'Unexpected anchor ' + needle);
  unique('{pilot:i,allowPromos:r}={pilot:void 0,allowPromos:false}');
  unique('function pI(t){');
  assert.equal((js.match(/\bpI\(/g) || []).length, 1, 'Unexpected active shop hook');
  function drop(left,right) {
    unique(left);
    const first=js.indexOf(left), end=js.indexOf(right,first+left.length);
    assert.ok(end>first && end-first<500,'Unexpected shop component bounds');
    js=js.slice(0,first)+js.slice(end);
  }
  drop(',i&&p==="Tienda"&&(0,k.jsx)(hS,', ',p==="Colecci');
  drop(',i&&!l.active_session_id&&(0,k.jsx)("button",{type:"button",onClick:()=>{S(""),y(!1),m("Tienda")', ']}),betaMetrics');
  for (const [from,to] of [
    [',...i?["Tienda"]:[]',''],
    ['function g(I){if(i){y(I==="panaderia");m("Tienda")}}','function g(){}'],
    ['I==="Tienda"?(0,k.jsx)(Sp,{size:22}):','']
  ]) {
    unique(from);
    js=js.replace(from,to);
  }
  assert.doesNotMatch(js,/m\("Tienda"\)|\(hS,|\.campaign-shop \.pilot-history/);
  return js;
};
