import { AppShell } from "@/components/AppShell";
import { AllowanceBanner } from "@/components/AllowanceBanner";
import { ActivityIcon, GuideIcon, StudentsIcon } from "@/components/icons";
import { holderForParent } from "@/domain/accounts";
import { activityCount } from "@/server/activity";
import { allowanceOf } from "@/server/ai/usage";
import { requireShell } from "@/server/auth/current";

export default async function ParentLayout({ children }: { children: React.ReactNode }) {
  const { user: { parent }, actor } = await requireShell("parent");
  const allowance = await allowanceOf(holderForParent(parent));
  return (
    <AppShell user={{ name: parent.name, role: "parent" }} allowance={allowance} nav={[{ href: "/students", label: "Students", icon: <StudentsIcon />, match: ["/parent"] }, { href: "/activity", label: "Activity", icon: <ActivityIcon />, count: await activityCount(actor) }, { href: "/guide", label: "How it works", icon: <GuideIcon /> }]}>
      <AllowanceBanner allowance={allowance} viewer="holder" />
      {children}
    </AppShell>
  );
}
