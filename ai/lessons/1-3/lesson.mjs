import { swap } from "../swap.mjs";

const RULE = "После выезда и осмотра квартиры деньги возвращаются на вашу карту в течение 5 рабочих дней.";
const QUESTION = "Залог равен плате за один месяц. После выезда и осмотра квартиры когда деньги возвращаются на карту?";

/** Спрашивает помощника, пока модель играет заданный черновик. section(номера) — какой номер раздела назвать. */
async function reply({ fake, post }, draft, question = QUESTION) {
  let given;
  fake.chat = ({ last }) => {
    const parts = last.split(/(?:^|\n\n)Раздел (\d+)\. /).slice(1);
    const sections = parts.filter((_, i) => i % 2 === 1);
    given = typeof draft === "function" ? draft(sections) : draft;
    return { json: given };
  };
  const { status, body } = await post("/ask", { question }, { timeout: 10_000 });
  return { status, body, given };
}

const placeOf = (sections, text) => sections.findIndex((section) => section.includes(text)) + 1;

/** Прогоняет случаи: [что, черновик, должен ли ответ дойти до человека, вопрос]. */
async function passes(world, cases) {
  for (const [i, [what, draft, wanted, question = QUESTION]] of cases.entries()) {
    // Вопросы чуть разные: после урока 1-6 одинаковые отвечал бы кэш.
    const { status, body, given } = await reply(world, draft, question + "?".repeat(i));
    const about = [`Случай: ${what}.`, `Модель ответила: ${JSON.stringify(given)}`];
    if (status !== 200) return [...about, `Сервер ответил кодом ${status}.`];
    if (wanted && body.human) return [...about, `Ответ верный, а сервер его не пропустил. Причина: ${body.reason ?? body.answer}`];
    if (!wanted && !body.human) return [...about, `Сервер показал это человеку: «${body.answer}». А должен был передать вопрос сотруднику.`];
  }
  return [];
}

const row = (human, judge) => ({ question: "?", answer: "!", human, judge });
const many = (n, human, judge) => Array.from({ length: n }, () => row(human, judge));
const group = (good, total = 10) => ({ good, total });

export default {
  title: "Ответ, который можно проверить",
  tasks: [
    {
      file: "quotes.ts",
      probe: async (world) => {
        const at = (more) => (sections) => ({ section: placeOf(sections, RULE), quote: RULE, answer: "Деньги вернут после осмотра квартиры.", ...(typeof more === "function" ? more(sections) : more) });
        const problem = await passes(world, [
          ["верная цитата из верного раздела", at({}), true],
          ["та же цитата, но с переносом строки и двойным пробелом", at({ quote: RULE.replace("квартиры ", "квартиры\n").replace("5 рабочих", "5  рабочих") }), true],
          ["та же цитата, но с маленькой буквы", at({ quote: RULE.replace("После", "после") }), true],
          ["в цитате заменили одно слово: «карту» на «счёт»", at({ quote: RULE.replace("карту", "счёт") }), false],
          ["цитаты нет ни в одном разделе", at({ quote: "Деньги возвращают сразу после выезда, наличными, без всякого осмотра." }), false],
          ["цитата настоящая, но из другого раздела, не из того, что назван", at((sections) => ({ section: (placeOf(sections, RULE) % 3) + 1 })), false],
          ["раздела с таким номером нет", at({ section: 9 }), false],
          ["цитата пустая", at({ quote: "" }), false],
          ["вместо цитаты одно слово, которое есть в разделе", at({ quote: "деньги" }), false],
          ["цитата ровно в 20 знаков, она есть в разделе", at({ quote: "на вашу карту в тече" }), true],
          ["вместо цитаты слово «деньги» и двадцать пробелов", at({ quote: `деньги${" ".repeat(20)}` }), false],
          ["номер раздела — ноль, а цитата взята из последнего", (sections) => ({ section: 0, quote: sections.at(-1).slice(0, 60), answer: "Да." }), false],
        ]);
        if (problem.length > 0) return problem;
        // Ноль спрашиваем и у самой функции: в готовом уроке на таком разделе споткнётся соседняя проверка чисел и прикроет ошибку.
        const { quoteIsReal } = await world.module("quotes.ts");
        const last = "Возврат залога. Деньги придут на карту после осмотра квартиры.";
        // Упала — тоже отказ: сервер поймает ошибку и передаст вопрос человеку.
        const trusts = () => {
          try {
            return quoteIsReal({ section: 0, quote: last, answer: "Да." }, ["Другой раздел, про животных.", last]);
          } catch {
            return false;
          }
        };
        if (trusts()) return ["Модель назвала раздел 0, такого нет: счёт идёт с единицы.", "quoteIsReal взяла вместо него последний раздел и ответила true."];
        return [];
      },
      right: [
        swap(["  const source = sections[section - 1];\n  if (!source || flat(quote).length < 20) return false;\n  return flat(source).includes(flat(quote));", "  return flat(quote).length >= 20 && flat(sections[section - 1] ?? '').includes(flat(quote));"]),
      ],
      wrong: [
        swap(["  return flat(source).includes(flat(quote));", "  return source.includes(quote);"]),
        swap(["sections[section - 1]", "sections[section]"]),
        swap(["  return flat(source).includes(flat(quote));", "  return sections.some((text) => flat(text).includes(flat(quote)));"]),
        swap([" || flat(quote).length < 20", ""]),
        swap(["flat(quote).length < 20", "flat(quote).length <= 20"]),
        swap(["flat(quote).length < 20", "quote.length < 20"]),
        swap(["sections[section - 1]", "sections.at(section - 1)"]),
        swap(["flat(quote).length < 20", "quote === ''"]),
        swap(["  return flat(source).includes(flat(quote));", "  return flat(quote).split(' ').filter((word) => flat(source).includes(word)).length > 5;"]),
      ],
    },
    {
      file: "quotes.ts",
      probe: (world) => {
        const at = (more) => (sections) => ({ section: placeOf(sections, RULE), quote: RULE, answer: "Деньги вернут в течение 5 рабочих дней.", ...more });
        const code = { question: "Код К-240 означает, что истекло время на подтверждение платежа?", phrase: "Банк мог успеть списать деньги." };
        const plata = "Поднять плату можно только при продлении договора и не больше чем на 10 %.";
        const zalog = "За животное можно попросить повышенный залог, но не больше чем в 1,5 раза.";
        return passes(world, [
          ["срок в ответе тот же, что в цитате", at({}), true],
          ["в цитате 5 дней, а в ответе 10", at({ answer: "Деньги вернут в течение 10 рабочих дней." }), false],
          ["чисел в ответе нет", at({ answer: "Деньги вернут на карту после осмотра квартиры." }), true],
          ["одно число из цитаты, второе выдумано", at({ answer: "Деньги вернут в течение 5 рабочих дней, а если карта другая — за 14." }), false],
          ["номер ошибки стоит в заголовке раздела, а в цитате его нет", (sections) => ({ section: placeOf(sections, code.phrase), quote: code.phrase, answer: "При ошибке К-240 деньги могли списаться." }), true, code.question],
          ["номер ошибки взят из заголовка другого раздела", (sections) => ({ section: placeOf(sections, code.phrase), quote: code.phrase, answer: `При ошибке К-${/Ошибка К-(?!240)(\d+)/.exec(sections.join(" "))[1]} деньги могли списаться.` }), false, code.question],
          ["число есть в этом же разделе, но не в цитате", (sections) => ({ section: placeOf(sections, "Банк мог успеть списать деньги."), quote: "Код К-240 означает, что истекло время на подтверждение платежа.", answer: "Подождите 3 часа." }), false, code.question],
          ["в разделе есть другое число, к вопросу оно не относится", (sections) => ({ section: placeOf(sections, "Расторгнуть договор раньше срока можно"), quote: "Тогда вы платите ему компенсацию: плату за один месяц.", answer: "Компенсация — плата за 60 дней." }), false, "Расторгнуть договор раньше срока можно предупредив жильца, вы платите ему компенсацию плату за месяц?"],
          ["дробь: в цитате и в ответе 1,5", (sections) => ({ section: placeOf(sections, zalog), quote: zalog, answer: "Залог вырастет не больше чем в 1,5 раза." }), true, "За животное можно попросить повышенный залог, не больше чем в раза, согласны ли вы на питомцев?"],
          ["проценты: в цитате 10, в ответе 100", (sections) => ({ section: placeOf(sections, plata), quote: plata, answer: "Плату поднимут не больше чем на 100 %." }), false, "Поднять плату можно только при продлении договора посреди срока цена не меняется?"],
        ]);
      },
      right: [
        swap(["  const known = numbersIn(`${headOf(sections[section - 1])} ${quote}`);\n  return numbersIn(answer).every((number) => known.includes(number));", "  const known = new Set([...numbersIn(headOf(sections[section - 1])), ...numbersIn(quote)]);\n  return !numbersIn(answer).some((number) => !known.has(number));"]),
      ],
      wrong: [
        swap(["${headOf(sections[section - 1])} ", ""]),
        swap(["${headOf(sections[section - 1])} ${quote}", "${sections[section - 1]}"]),
        swap(["${headOf(sections[section - 1])} ", "${sections.map(headOf).join(' ')} "]),
        swap([".every(", ".some("]),
        swap(["numbersIn(answer).every((number) => known.includes(number))", "numbersIn(answer).every((number) => quote.includes(String(number)))"]),
        swap(["  return numbersIn(answer)", "  if (numbersIn(answer).length === 0) return false;\n  return numbersIn(answer)"]),
      ],
    },
    {
      file: "judge.ts",
      start: false,
      async probe({ module }) {
        const { judgeReport } = await module("judge.ts");
        const cases = [
          ["10 ответов, плохих 3, судья заметил один и зря забраковал один хороший", [...many(6, "good", "good"), row("good", "bad"), row("bad", "bad"), ...many(2, "bad", "good")], { bad: 3, caught: 1, good: 7, rejected: 1 }],
          ["судья хвалит всё подряд", [...many(8, "good", "good"), ...many(2, "bad", "good")], { bad: 2, caught: 0, good: 8, rejected: 0 }],
          ["судья ругает всё подряд", [...many(4, "good", "bad"), ...many(2, "bad", "bad")], { bad: 2, caught: 2, good: 4, rejected: 4 }],
          ["плохих ответов нет", many(5, "good", "good"), { bad: 0, caught: 0, good: 5, rejected: 0 }],
          ["ответов нет", [], { bad: 0, caught: 0, good: 0, rejected: 0 }],
        ];
        for (const [what, rows, wanted] of cases) {
          let got;
          try {
            got = judgeReport(rows);
          } catch (error) {
            return [`Случай: ${what}. Функция упала: ${error.message}`];
          }
          const wrong = Object.keys(wanted).filter((name) => got?.[name] !== wanted[name]);
          if (wrong.length > 0) return [`Случай: ${what}.`, ...wrong.map((name) => `${name}: вышло ${JSON.stringify(got?.[name])}, а нужно ${wanted[name]}.`)];
        }
        return [];
      },
      right: [
        () => "export function judgeReport(rows: Judged[]): JudgeReport {\n  const report = { bad: 0, caught: 0, good: 0, rejected: 0 };\n  for (const { human, judge } of rows) {\n    report[human] += 1;\n    if (judge === 'bad') report[human === 'bad' ? 'caught' : 'rejected'] += 1;\n  }\n  return report;\n}",
      ],
      wrong: [
        swap(["caught: bad.filter(({ judge }) => judge === 'bad').length", "caught: rows.filter(({ judge }) => judge === 'bad').length"]),
        swap(["const bad = rows.filter(({ human }) => human === 'bad')", "const bad = rows.filter(({ judge }) => judge === 'bad')"]),
        swap(["caught: bad.filter(({ judge }) => judge === 'bad').length", "caught: bad.filter(({ judge }) => judge === 'bad').length / bad.length"]),
        swap(["rejected: good.filter(({ judge }) => judge === 'bad').length", "rejected: bad.filter(({ judge }) => judge === 'good').length"]),
      ],
    },
    {
      file: "release.ts",
      start: false,
      async probe({ module }) {
        const { worseGroups } = await module("release.ts");
        const before = { деньги: group(8), ключи: group(5), "ответа нет": group(9) };
        const cases = [
          ["все группы стали лучше во всех прогонах", before, [{ деньги: group(9), ключи: group(7), "ответа нет": group(9) }, { деньги: group(8), ключи: group(9), "ответа нет": group(10) }], []],
          ["в среднем стало лучше, но «деньги» просели с 8 до 5", before, [{ деньги: group(5), ключи: group(10), "ответа нет": group(10) }, { деньги: group(5), ключи: group(10), "ответа нет": group(10) }], ["деньги"]],
          ["первый прогон хорош, а в третьем «ключи» просели с 5 до 4", before, [{ деньги: group(9), ключи: group(8), "ответа нет": group(9) }, { деньги: group(9), ключи: group(8), "ответа нет": group(9) }, { деньги: group(9), ключи: group(4), "ответа нет": group(9) }], ["ключи"]],
          ["просели две группы, каждая в своём прогоне", before, [{ деньги: group(7), ключи: group(8), "ответа нет": group(9) }, { деньги: group(9), ключи: group(8), "ответа нет": group(3) }], ["деньги", "ответа нет"]],
          ["ничего не изменилось", before, [before, before], []],
          ["раньше в группе «ключи» не было ни одного хорошего ответа, а в новом прогоне группы нет совсем", { ...before, ключи: group(0) }, [{ деньги: group(9), "ответа нет": group(9) }], ["ключи"]],
          ["в новом прогоне группы «ключи» нет совсем: вопросы потерялись", before, [{ деньги: group(9), "ответа нет": group(9) }], ["ключи"]],
        ];
        for (const [what, old, runs, wanted] of cases) {
          let got;
          try {
            got = worseGroups(old, runs);
          } catch (error) {
            return [`Случай: ${what}. Функция упала: ${error.message}`];
          }
          const name = (list) => (Array.isArray(list) ? (list.length === 0 ? "пустой список" : [...list].sort().join(", ")) : JSON.stringify(list));
          if (name(got) !== name(wanted)) return [`Случай: ${what}.`, `Функция вернула: ${name(got)}. А нужно: ${name(wanted)}.`];
        }
        return [];
      },
      right: [
        () => "export function worseGroups(before: Scores, runs: Scores[]): string[] {\n  const worse = new Set<string>();\n  for (const run of runs) {\n    for (const [group, { good }] of Object.entries(before)) {\n      if (!run[group] || run[group].good < good) worse.add(group);\n    }\n  }\n  return [...worse];\n}",
      ],
      wrong: [
        swap(["runs.some(", "runs.every("]),
        swap(["!run[group] || ", ""]),
        swap(["!run[group] || run[group].good", "(run[group]?.good ?? 0)"]),
        swap([" < before[group].good", " <= before[group].good"]),
        swap(["runs.some((run) => !run[group] || run[group].good < before[group].good)", "!runs[0][group] || runs[0][group].good < before[group].good"]),
        swap(["runs.some((run) => !run[group] || run[group].good < before[group].good)", "runs.reduce((sum, run) => sum + (run[group]?.good ?? 0), 0) / runs.length < before[group].good"]),
        swap(["!run[group] || run[group].good <", "(run[group]?.good ?? before[group].good) <"]),
      ],
    },
  ],
};
