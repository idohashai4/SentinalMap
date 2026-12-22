import { useEffect, useState } from "react";

// Same breakpoint as Tailwind's `lg`: below it the map fills the screen and the
// console becomes a sheet at the bottom.
const query = "(max-width: 1023px)";

export default function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return phone;
}
