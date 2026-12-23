// The exhibit strip (drawn with the exhibits in main.ts) links to the four exhibit sections.
// It marks the link of the exhibit being read with aria-current (the accent underline), and
// follows a strip link that opened the page before the exhibits existed.
export function followStrip(): void {
  const cells = [...document.querySelectorAll<HTMLAnchorElement>('.exhibit-strip-item')]
    .map((link) => ({ link, target: document.getElementById(link.hash.slice(1)) }))
    .filter((cell): cell is { link: HTMLAnchorElement; target: HTMLElement } => cell.target !== null);

  let frame = 0;
  const markCurrent = (): void => {
    frame = 0;
    const line = (document.querySelector('.cl-topbar')?.getBoundingClientRect().bottom ?? 0) + innerHeight / 3;
    let current: HTMLAnchorElement | null = null;
    for (const { link, target } of cells) if (target.getBoundingClientRect().top <= line) current = link;
    for (const { link } of cells) {
      if (link === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(markCurrent);
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  markCurrent();

  cells.find(({ link }) => link.hash === location.hash)?.target.scrollIntoView({ block: 'start' });
}
