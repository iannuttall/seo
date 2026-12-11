// Search Console names countries by their three-letter ISO 3166 code, such
// as gbr. Each pair below is that code and the two-letter one, which the
// browser turns into a name.
const PAIRS =
  'abwaw afgaf agoao aiaai alaax albal andad areae argar armam asmas ' +
  'ataaq atftf atgag ausau autat azeaz bdibi belbe benbj besbq bfabf ' +
  'bgdbd bgrbg bhrbh bhsbs bihba blmbl blrby blzbz bmubm bolbo brabr ' +
  'brbbb brnbn btnbt bvtbv bwabw cafcf canca cckcc chech chlcl chncn ' +
  'civci cmrcm codcd cogcg cokck colco comkm cpvcv cricr cubcu cuwcw ' +
  'cxrcx cymky cypcy czecz deude djidj dmadm dnkdk domdo dzadz ecuec ' +
  'egyeg erier esheh espes estee ethet finfi fjifj flkfk frafr frofo ' +
  'fsmfm gabga gbrgb geoge ggygg ghagh gibgi gingn glpgp gmbgm gnbgw ' +
  'gnqgq grcgr grdgd grlgl gtmgt gufgf gumgu guygy hkghk hmdhm hndhn ' +
  'hrvhr htiht hunhu idnid imnim indin iotio irlie irnir irqiq islis ' +
  'isril itait jamjm jeyje jorjo jpnjp kazkz kenke kgzkg khmkh kirki ' +
  'knakn korkr kwtkw laola lbnlb lbrlr lbyly lcalc lieli lkalk lsols ' +
  'ltult luxlu lvalv macmo mafmf marma mcomc mdamd mdgmg mdvmv mexmx ' +
  'mhlmh mkdmk mliml mltmt mmrmm mneme mngmn mnpmp mozmz mrtmr msrms ' +
  'mtqmq musmu mwimw mysmy mytyt namna nclnc nerne nfknf ngang nicni ' +
  'niunu nldnl norno nplnp nrunr nzlnz omnom pakpk panpa pcnpn perpe ' +
  'phlph plwpw pngpg polpl pripr prkkp prtpt prypy pseps pyfpf qatqa ' +
  'reure rouro rusru rwarw sausa sdnsd sensn sgpsg sgsgs shnsh sjmsj ' +
  'slbsb slesl slvsv smrsm somso spmpm srbrs ssdss stpst sursr svksk ' +
  'svnsi swese swzsz sxmsx sycsc syrsy tcatc tcdtd tgotg thath tjktj ' +
  'tkltk tkmtm tlstl tonto ttott tuntn turtr tuvtv twntw tzatz ugaug ' +
  'ukrua umium uryuy usaus uzbuz vatva vctvc venve vgbvg virvi vnmvn ' +
  'vutvu wlfwf wsmws xkkxk yemye zafza zmbzm zwezw'

const TWO = new Map(
  PAIRS.split(' ').map((pair) => [pair.slice(0, 3), pair.slice(3)]),
)

export function countryName(code: string): string {
  const two = TWO.get(code.toLowerCase())
  if (!two) return code === 'zzz' ? 'Unknown region' : code.toUpperCase()
  try {
    return (
      new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(
        two.toUpperCase(),
      ) ?? code.toUpperCase()
    )
  } catch {
    return code.toUpperCase()
  }
}

// The two-letter code research takes, or null for an unknown region.
export const countryCode = (code: string): string | null =>
  TWO.get(code.toLowerCase()) ?? null
