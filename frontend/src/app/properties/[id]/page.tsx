import { demoParams } from "@/lib/demo";
import PropertyPage from "./view";

export const generateStaticParams = () => demoParams("id");

export default function Page() {
  return <PropertyPage />;
}
