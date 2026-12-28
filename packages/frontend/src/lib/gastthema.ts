/**
 * Volgt of de app om een ingebed blok heen (zie src/inbed.tsx) licht of donker is.
 * We kijken naar de achtergrond die echt achter het blok staat, niet naar een
 * klasse of attribuut: hoe de gastversie haar thema aanzet, is haar zaak.
 */
export type Kleur = readonly [r: number, g: number, b: number, a: number];

/** Is deze achtergrondkleur (0-255) donker? Relatieve luminantie volgens WCAG. */
export function isDonker([r, g, b]: Kleur): boolean {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  // 0,18 is het omslagpunt waar wit en zwart ongeveer even goed leesbaar zijn.
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.18;
}

/** De eerste (vrijwel) dekkende achtergrond, van binnen naar buiten; anders licht. */
export function donkereAchtergrond(kleuren: Iterable<Kleur>): boolean {
  for (const k of kleuren) if (k[3] >= 128) return isDonker(k);
  return false;
}

/** Zet elke CSS-kleur (ook oklch) om naar rgba door hem te tekenen. */
function maakKleurlezer(): (css: string) => Kleur {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return (css) => {
    if (!ctx) return [255, 255, 255, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a];
  };
}

/**
 * Zet `data-donker` op `el` zolang de omgeving donker is; geeft een opruimfunctie
 * terug. `el` moet al in de pagina staan: de voorouders liggen vanaf hier vast.
 */
export function volgGastthema(el: HTMLElement): () => void {
  const lees = maakKleurlezer();
  function* achtergronden() {
    for (let e: Element | null = el; e; e = e.parentElement) yield lees(getComputedStyle(e).backgroundColor);
  }
  const bepaal = () => el.toggleAttribute("data-donker", donkereAchtergrond(achtergronden()));

  const waarnemer = new MutationObserver(bepaal);
  for (let e = el.parentElement; e; e = e.parentElement) {
    waarnemer.observe(e, { attributes: true });
  }
  // Een themawissel met een kleurovergang is pas na de overgang af te lezen.
  const naOvergang = (e: TransitionEvent) => {
    if (e.propertyName === "background-color" && e.target instanceof Element && e.target.contains(el)) bepaal();
  };
  const systeem = window.matchMedia("(prefers-color-scheme: dark)");
  document.addEventListener("transitionend", naOvergang);
  systeem.addEventListener("change", bepaal);
  bepaal();
  return () => {
    waarnemer.disconnect();
    document.removeEventListener("transitionend", naOvergang);
    systeem.removeEventListener("change", bepaal);
    el.removeAttribute("data-donker");
  };
}
