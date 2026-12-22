/**
 * Keep the row being entered in view when a code board is too tall for the screen and scrolls. Call
 * the returned function after each render; it also runs when the board gets its size after mounting.
 */
export function followRow(board: HTMLElement): () => void {
  const show = () => {
    if (board.scrollHeight <= board.clientHeight) return;
    const row = board.querySelector<HTMLElement>('.code-row.reveal, .code-row.cur');
    // The row, with a peek at the next one so it's clear there are more.
    if (row) board.scrollTop = row.offsetTop + row.offsetHeight * 1.5 - board.clientHeight;
  };
  new ResizeObserver(show).observe(board);
  return show;
}
