import { Lightbox, type LightboxPhoto } from "@/registry/ui/lightbox/lightbox";
import { bool, defineEntry, select, withIcons } from "../schema";
import { PHOTO_ORIENTATION_ICONS } from "../setting-icons";

// One photo in each orientation, so the full-screen fit shows against the viewport's width and
// its height. Sizes are the files' own, in CSS pixels.
const SINGLE = {
  landscape: {
    src: "/images/lightbox/amphitheatre.webp",
    width: 1586,
    height: 992,
    alt: "An aerial view of a sculptural concrete terrace cut into a grassy hillside beside a vineyard, opening onto a small amphitheatre",
    caption: "A terrace and amphitheatre folded into a hillside above the vines.",
  },
  portrait: {
    src: "/images/lightbox/iceberg.webp",
    width: 1500,
    height: 1765,
    alt: "An iceberg half-hidden in fog over dark water",
    caption: "An iceberg in fog, its far side lost to the haze.",
  },
} as const satisfies Record<string, LightboxPhoto>;

// Several photos shown as one frame, which takes the first one's shape and crops the rest.
const MULTIPLE: readonly LightboxPhoto[] = [
  {
    src: "/images/lightbox/power-station.webp",
    width: 2000,
    height: 1500,
    alt: "Battersea Power Station, brick with four white chimneys, across the Thames",
    caption: "Battersea Power Station, home of Apple Music Hall, from across the Thames.",
  },
  {
    src: "/images/lightbox/theatre.webp",
    width: 2000,
    height: 1186,
    alt: "The empty stage of Apple Music Hall, framed by rounded light strips, rows of orange seats beyond",
    caption: "Apple Music Hall, seen from the stage.",
  },
  {
    src: "/images/lightbox/loft.webp",
    width: 2000,
    height: 1500,
    alt: "The foyer of Apple Music Hall: brick walls, a steel stair, and a red sofa below a tall window",
    caption: "The foyer of Apple Music Hall.",
  },
  {
    src: "/images/lightbox/gallery.webp",
    width: 2000,
    height: 1500,
    alt: "A dark corridor in Apple Music Radio's London studios, hung with photos of musicians, an orange bench along the windows",
    caption: "A corridor in Apple Music Radio's London studios, hung with photos of musicians.",
  },
];

const withCaption = (photo: LightboxPhoto, caption: boolean) => ({ ...photo, caption: caption ? photo.caption : undefined });

export const lightboxEntry = defineEntry({
  slug: "lightbox",
  name: "Lightbox",
  controls: {
    photos: withIcons(select(["landscape", "portrait", "multiple"], "landscape", "Photos"), PHOTO_ORIENTATION_ICONS),
    caption: bool(false, "Caption"),
  },
  render({ photos, caption }) {
    if (photos === "multiple") {
      return <Lightbox photos={MULTIPLE.map((photo) => withCaption(photo, caption))} className="w-80" />;
    }
    return <Lightbox key={photos} {...withCaption(SINGLE[photos], caption)} className={photos === "landscape" ? "w-80" : "w-56"} />;
  },
});
