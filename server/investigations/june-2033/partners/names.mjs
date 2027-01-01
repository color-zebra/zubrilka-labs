/** Двенадцать агентств. slow — программа разбирает сообщения раз в минуту, а не сразу. Ключ у каждого свой, имя по нему знает и прокси. */
export const PARTNERS = [
  ["klim"], ["alye-parusa"], ["poputchik", "slow"], ["dom-u-morya"], ["sem-vetrov"], ["otpusk24"],
  ["veter"], ["kompas", "slow"], ["tropa"], ["gorod-i-more"], ["leto"], ["chemodan"],
].map(([name, pace]) => ({ name, slow: pace === "slow", key: `Bearer kl_${name}` }));
