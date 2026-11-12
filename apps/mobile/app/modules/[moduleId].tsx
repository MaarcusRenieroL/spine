import { MODULE_CATALOG } from "../../src/lib/modules";
import { FinanceScreen } from "../../src/screens/finance/finance-screen";
import { UpcomingModuleScreen } from "../../src/screens/upcoming-module-screen";

export default function ModuleRoute({ params }: { params: { moduleId: string } }) {
  const moduleId = params.moduleId;
  const mod = MODULE_CATALOG[moduleId];

  if (!mod) {
    return <UpcomingModuleScreen />;
  }

  if (!mod.implemented) {
    return <UpcomingModuleScreen />;
  }

  // Render implemented modules
  switch (moduleId) {
    case "finance":
      return <FinanceScreen />;
    default:
      return <UpcomingModuleScreen />;
  }
}
