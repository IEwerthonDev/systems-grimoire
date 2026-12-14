/* /d/<slug> e /duelo/<slug>: o HTML vem da função (metas para as prévias do X/WhatsApp); no navegador, abre no app.
   Só segue para /play?d=<slug> ou /play?duel=<slug> (nada de URL de fora). */
(function (w) {
  var m = w.document.querySelector('meta[name="sg-open"]');
  var target = m && m.getAttribute('content');
  if (target && /^\/play\?(d|duel)=[0-9A-Za-z]{8}$/.test(target)) w.location.replace(target);
})(window);
