// Страницы для гостя.
const safe = (text) => String(text).replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const page = (title, body) => `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title)}</title>
<style>body{font:18px/1.5 system-ui;max-width:34rem;margin:2rem auto;padding:0 1rem;color:#233}label{display:block;margin:.5rem 0}button,input{font:inherit;padding:.4rem .8rem}</style>
<h1>${safe(title)}</h1>
${body}
</html>
`;

export const menuPage = ({ name, open, dishes }, { room = "", wishes = false } = {}) => page(`Завтрак в «${name}»`, !open
  ? "<p>Завтра кухня не работает.</p>"
  : `<form method="post" action="order">
${dishes.map(({ id, name: dish, price }) => `<label><input type="radio" name="dish" value="${id}" required> ${safe(dish)} — ${safe(price)}</label>`).join("\n")}
<label>Апартамент <input name="room" value="${safe(room)}" size="6" required></label>
${wishes ? '<label>Пожелания<br><textarea name="wish" rows="3" cols="34"></textarea></label>' : ""}
<button>Заказать на завтра</button>
</form>`);
export const donePage = ({ id }) => page("Завтрак заказан", `<p>Номер заказа — <b>${id}</b>. Привезём завтра к восьми.</p>`);
export const sorryPage = (text) => page("Не получилось", `<p>${safe(text)}</p>`);
