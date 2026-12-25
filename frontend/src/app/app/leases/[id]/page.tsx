import { demoParams } from "@/lib/demo";
import LeasePage from "./view";

export const generateStaticParams = () => demoParams("id");

export default function Page() {
  return <LeasePage />;
}
