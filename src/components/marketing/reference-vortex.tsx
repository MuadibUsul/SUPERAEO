import type { Locale } from "@/i18n/config";
import { ReferenceVortexCanvas } from "./reference-vortex-canvas";
import "./reference-vortex.css";

export function ReferenceVortex({ locale }: { locale: Locale }) {
  return <ReferenceVortexCanvas locale={locale} interactive />;
}
