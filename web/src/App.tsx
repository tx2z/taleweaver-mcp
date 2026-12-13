import { NotFound } from "@/components/NotFound"
import { Button } from "@/components/ui/8bit/button"
import { signOut } from "@/lib/data"
import { useOwner } from "@/lib/hooks"
import { Link, matchRoute, usePath } from "@/lib/router"
import { CampaignListPage } from "@/pages/CampaignListPage"
import { CampaignPage } from "@/pages/CampaignPage"
import { SignInPage } from "@/pages/SignInPage"
import { TablePage } from "@/pages/TablePage"

export function App() {
  const owner = useOwner()
  const route = matchRoute(usePath())

  if (owner.status !== "ready") {
    return <Shell>{owner.status === "loading" ? <p>Loading...</p> : <p role="alert">Sign-in is unavailable.</p>}</Shell>
  }
  if (owner.value === null) {
    return (
      <Shell>
        <SignInPage />
      </Shell>
    )
  }
  const { uid } = owner.value
  if (route.name === "table") return <TablePage key={route.campaignId} campaignId={route.campaignId} />
  return (
    <Shell
      actions={
        <Button
          type="button"
          size="sm"
          onClick={() => {
            void signOut()
          }}
        >
          Sign out
        </Button>
      }
    >
      {route.name === "home" && <CampaignListPage ownerUid={uid} />}
      {route.name === "campaign" && <CampaignPage key={route.campaignId} campaignId={route.campaignId} />}
      {route.name === "notFound" && <NotFound what="Page" />}
    </Shell>
  )
}

function Shell({ actions, children }: { actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 p-4">
      <header className="flex items-center justify-between gap-4">
        <Link to="/" className="font-pixel text-sm">
          TaleWeaver
        </Link>
        {actions}
      </header>
      <main>{children}</main>
    </div>
  )
}
