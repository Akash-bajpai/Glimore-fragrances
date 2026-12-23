import { getCurrentUser } from "@/lib/auth";
import { AccountNav } from "@/components/account/AccountNav";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();

  return (
    <div className="section-px mx-auto max-w-6xl py-16 sm:py-24 print:max-w-none print:p-0">
      <div className="mb-10 print:hidden">
        <span className="eyebrow">My Account</span>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">
          Welcome back{user ? `, ${user.name.split(" ")[0]}` : ""}
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[220px_1fr] print:block">
        <div className="print:hidden">
          <AccountNav />
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}
