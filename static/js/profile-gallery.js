/* A character in a profile's gallery opens a card with its details. */
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var open = e.target.closest('[data-open-character]');
    if (open) { var card = document.getElementById(open.getAttribute('data-open-character')); if (card && !card.open) card.showModal(); return; }
    if (e.target.matches('dialog.char-card')) e.target.close();       // a click on the backdrop
  });
}());
