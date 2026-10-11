const str = String.raw`{"text": "Here is \frac{1}{2} and \n and \textbf{bold} and \"quote\" and \u1234."}`;
console.log("Original:", str);
let sanitized = str.replace(/(?<!\\)\\(?:([rnbtf][a-zA-Z]+)|([a-gijklo-pquv-z])|([{}()\[\]<>\\_]))/gi, (match, p1, p2, p3) => {
    return '\\\\' + (p1 || p2 || p3 || "");
});
console.log("Sanitized:", sanitized);
try {
  console.log("Parsed:", JSON.parse(sanitized));
} catch(e) {
  console.log("Error:", e.message);
}
