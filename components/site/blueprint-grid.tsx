import { siteNav } from "@/lib/site-nav";
import { BlueprintCanvas } from "./blueprint-canvas";

export function BlueprintGrid() {
  const items = siteNav().flatMap(group => group.items.flatMap(({ blueprint, href, title }) =>
    blueprint ? [{ blueprint, href, title }] : []
  ));
  return <BlueprintCanvas items={items} />;
}
