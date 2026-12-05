// Guard for the regular-expression option of Find and replace. A pattern such as (a+)+$ takes exponential time on some text and would
// freeze the tab, including when it arrives in a shared link, so patterns of that shape are refused. Overlapping alternations such as
// (a|a)+ are not detected. Pure: no DOM access.

const UNBOUNDED = /^\{\d+,\}/;

/** True when `src` repeats a group that itself contains an unbounded repeat, the classic shape of catastrophic backtracking. */
export function nestedRepeat(src) {
  const repeatsAt = (i) => src[i] === '+' || src[i] === '*' || (src[i] === '{' && UNBOUNDED.test(src.slice(i)));
  const open = []; // for each open group: does its body hold an unbounded repeat?
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (inClass) inClass = c !== ']';
    else if (c === '[') inClass = true;
    else if (c === '(') open.push(false);
    else if (c === ')') {
      const inner = open.pop() ?? false;
      if (inner && repeatsAt(i + 1)) return true;
      if (inner && open.length) open[open.length - 1] = true;
    } else if (open.length && repeatsAt(i)) open[open.length - 1] = true;
  }
  return false;
}
