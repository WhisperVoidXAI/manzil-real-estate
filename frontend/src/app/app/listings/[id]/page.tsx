import { demoParams } from "@/lib/demo";
import ManageListing from "./view";

export const generateStaticParams = () => demoParams("id");

export default function Page() {
  return <ManageListing />;
}
