'use strict';
const assert=require('node:assert/strict');

// Google Identity branding configurator, light pill, centered, Spanish.
// https://developers.google.com/identity/branding-guidelines#render_html_button_element
function googleButton(h,disabled,onClick){
  const paths=[
  [
    "#EA4335",
    "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
  ],
  [
    "#4285F4",
    "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
  ],
  [
    "#FBBC05",
    "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
  ],
  [
    "#34A853",
    "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
  ],
  [
    "none",
    "M0 0h48v48H0z"
  ]
];
  return h('button',{className:'gsi-material-button',type:'button',disabled,onClick},
    h('div',{className:'gsi-material-button-state'}),
    h('div',{className:'gsi-material-button-content-wrapper'},
      h('div',{className:'gsi-material-button-icon','aria-hidden':true},
        h('svg',{viewBox:'0 0 48 48',xmlns:'http://www.w3.org/2000/svg',style:{display:'block'}},
          paths.map(([fill,d])=>h('path',{key:fill,fill,d})))),
      h('span',{className:'gsi-material-button-contents'},'Continuar con Google')));
}

function vignette(h,image,ids){
  const board=!!ids;
  return h('div',{className:'first-scene','aria-hidden':true},
    h('div',{className:'first-halo'}),
    h('img',{className:'first-host',src:'/campaign-v3/guardians/nube-happy.webp',alt:''}),
    h('div',{className:board?'first-mini':'first-fan'},
      (board?ids.split(',').map(Number):[22,46,1]).map(n=>h('img',{key:n,src:image(n),alt:''}))),
    ['✦','✧','✦','✦'].map((s,i)=>h('i',{key:i},s)));
}
module.exports=js=>{
  function replace(from,to){
    assert.equal(js.split(from).length,2,from);
    js=js.replace(from,()=>to)
  }
  const start=js.indexOf('(0,pt.jsxs)("header",{className:"beta-brand"');
  const end=js.indexOf('(0,pt.jsx)("h1",{id:"campaign-login-title"',start);
  assert(start>0&&end>start&&end-start<1600);
  const readBoard=js.match(/\(function getBoard\(\)\{[^]*?\}\)\(\)/)[0];
  replace(js.slice(start,end),
    '(0,pt.jsxs)("header",{className:"first-brand",children:[(0,pt.jsx)("img",{src:"/brand/favicon-carta01.svg",alt:""}),(0,pt.jsx)("strong",{children:"Axolotto"}),(0,pt.jsx)("span",{children:"Lotería mexicana"})]}),'+
    '('+vignette+')(Tr.createElement,$r,'+readBoard+'),');
  replace('className:"campaign-login","aria-labelledby"','className:"campaign-login axo-access","aria-labelledby"');
  replace('Crea tu cuenta con Google en este navegador para conservar tu primera tabla. Si ya tienes cuenta, mantendrás tus tablas actuales.','Crea tu cuenta con Google aquí para guardar esta tabla. Si ya jugabas con cuenta, conservarás tus tablas anteriores.');
  replace('c.google&&(0,pt.jsx)("button",{className:"primary beta-join-button",type:"button",disabled:E||h,onClick:()=>{M(z)},children:"Continuar con Google"})',
    'c.google&&('+googleButton+')(Tr.createElement,E||h,()=>{M(z)})');
  const foot=js.slice(js.indexOf('(0,pt.jsxs)("footer",{className:"beta-legal"'),js.indexOf(',e?(0,pt.jsxs)(pt.Fragment,{children:[a&&'));
  assert(foot.length>0&&foot.length<600);
  replace(foot+',','');
  replace('children:w||r})]});function K()', 'children:w||r}),'+foot+']});function K()');
  replace('className:W==="practice"?"journey-welcome','className:W==="board"?"journey-welcome onboarding-welcome axo-board-tour":W==="practice"?"journey-welcome');
  replace('Paso 3 de 3 · Conoce tu tabla','Paso 3 de 3');
  replace('(0,k.jsx)("h1",{children:"Tu primera tabla"}),(0,k.jsx)("p",{children:"Esta tabla es tuya. Mira las 16 cartas y toca «Aprender a marcar» debajo de la tabla."}),(0,k.jsx)(zi,{board:da,cards:l.catalog})',
    '(0,k.jsxs)("div",{className:"first-caption",children:[(0,k.jsx)("img",{src:"/campaign-v3/guardians/nube-happy.webp",alt:""}),(0,k.jsxs)("div",{children:[(0,k.jsx)("h1",{children:"Tu primera tabla"}),(0,k.jsx)("p",{children:"Cuando canten una de tus 16 cartas, tócala para marcarla."})]})]}),(0,k.jsx)("div",{className:"first-paper",children:(0,k.jsx)(zi,{board:da,cards:l.catalog})})');
  return js;
};
