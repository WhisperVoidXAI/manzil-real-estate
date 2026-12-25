import { usePathname } from "next/navigation";

/** Static hosting adds a trailing slash ("/app/"). Compare paths without it. */
export const plainPath = (path: string) => path.replace(/(.)\/+$/, "$1");

export const usePagePath = () => plainPath(usePathname());
