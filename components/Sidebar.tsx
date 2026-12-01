'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LayoutDashboard, Inbox, ClipboardList, Users, Briefcase, ShieldCheck, BarChart3, ArrowLeft, FolderLock, Folders, Files, Home, Contact, TrendingUp, Workflow, Landmark, ScrollText, ShoppingBag, Wallet, Settings, FileText, Menu, X, Archive, FolderKanban, History, ListChecks, Sliders, UploadCloud, Building2, UserCog, FileSpreadsheet, UsersRound, Ticket, PackageCheck } from 'lucide-react'
import { useLocale } from '@/lib/i18n/LocaleContext'
import type { StringKey } from '@/lib/i18n/translations'
import { SignOutButton } from '@/app/app/SignOutButton'

export type SidebarCounts = {
  applications: number
  onboarding: number
  employees: number
  certs: number
  jobs: number
  costs: number
  /** DMS: confidential + restricted document count (badge on Home) */
  dmsSensitive: number
  /** DMS: in-flight workflow runs (badge on Workflows nav item) */
  dmsActiveWorkflows: number
  /** CRM: open tasks (kind='task' AND completed=false) badge on Home */
  crmOpenTasks: number
}

export type SidebarUser = {
  full_name: string | null
  email: string | null
  dsb_role?: 'employee' | 'supervisor' | 'owner' | 'developer' | 'viewer' | 'deliverer' | null
}

type Item = {
  href: string
  labelKey: StringKey
  icon: typeof LayoutDashboard
  countKey?: keyof SidebarCounts
}

// Nav items are module-scoped now that the suite shell sits at /app.
// Each module gets its own ITEMS list and the sidebar picks one based on
// the current pathname.
const HR_ITEMS: Item[] = [
  { href: '/app/hr',              labelKey: 'nav.dashboard',    icon: LayoutDashboard },
  { href: '/app/hr/applications', labelKey: 'nav.applications', icon: Inbox,         countKey: 'applications' },
  { href: '/app/hr/onboarding',   labelKey: 'nav.onboarding',   icon: ClipboardList,  countKey: 'onboarding' },
  { href: '/app/hr/employees',    labelKey: 'nav.employees',    icon: Users,          countKey: 'employees' },
  { href: '/app/hr/certs',        labelKey: 'nav.certs',        icon: ShieldCheck,    countKey: 'certs' },
  { href: '/app/hr/jobs',         labelKey: 'nav.jobs',         icon: Briefcase,      countKey: 'jobs' },
  { href: '/app/hr/costs',        labelKey: 'nav.costs',        icon: BarChart3,      countKey: 'costs' },
]

const DMS_ITEMS: Item[] = [
  { href: '/app/dms',           labelKey: 'dms.nav.home',      icon: FolderLock, countKey: 'dmsSensitive' },
  { href: '/app/dms/clients',   labelKey: 'dms.nav.clients',   icon: Folders },
  { href: '/app/dms/all',       labelKey: 'dms.nav.all',       icon: Files },
  { href: '/app/dms/workflows', labelKey: 'dms.nav.workflows', icon: Workflow,   countKey: 'dmsActiveWorkflows' },
]

const CRM_ITEMS: Item[] = [
  { href: '/app/crm',          labelKey: 'crm.nav.home',     icon: Home,       countKey: 'crmOpenTasks' },
  { href: '/app/crm/clients',  labelKey: 'crm.nav.clients',  icon: Folders },
  { href: '/app/crm/deals',    labelKey: 'crm.nav.deals',    icon: TrendingUp },
  { href: '/app/crm/contacts', labelKey: 'crm.nav.contacts', icon: Contact },
]

// Escrow Control nav — temporarily hidden after the disbursement pivot.
// Keep the definitions around in case we revive the module; the sidebar simply
// never routes here.
const ESCROW_ITEMS: Item[] = [
  // { href: '/app/escrow',           labelKey: 'escrow.nav.home',      icon: Landmark },        // hidden
  // { href: '/app/escrow/vouchers',  labelKey: 'escrow.nav.vouchers',  icon: ScrollText },      // hidden
  // { href: '/app/escrow/suppliers', labelKey: 'escrow.nav.suppliers', icon: ShoppingBag },     // hidden
  // { href: '/app/escrow/deposits',  labelKey: 'escrow.nav.deposits',  icon: Wallet },          // hidden
  // { href: '/app/escrow/settings',  labelKey: 'escrow.nav.settings',  icon: Settings },        // hidden
]

// Disbursements (الصرف) — the active workflow module. Kept only for the
// legacy flat-list fallback and the isActive() checks below; the new grouped
// UI lives in DSB_GROUPS and is what actually renders. Deleting these would
// noise up the file diff for no runtime gain.
const DSB_ITEMS: Item[] = [
  { href: '/app/disbursements',           labelKey: 'dsb.nav.home',      icon: LayoutDashboard },
  { href: '/app/disbursements/board',     labelKey: 'dsb.nav.board',     icon: Inbox },
  { href: '/app/disbursements/documents', labelKey: 'dsb.nav.documents', icon: FileText },
  { href: '/app/disbursements/archive',   labelKey: 'dsb.nav.archive',   icon: Archive },
  { href: '/app/disbursements/admin',     labelKey: 'dsb.nav.admin',     icon: Settings },
]
void DSB_ITEMS // silence unused warning — see comment above.

// -------------------------------------------------------------------------
// Disbursements — grouped sidebar (replaces the flat list above).
// Sections read top-to-bottom in order of what an owner opens most often:
//   1. العمليات اليومية — the case pipeline (workflow)
//   2. البيانات        — data browsers (projects, payments)
//   3. التقارير        — reports (owner-only)
//   4. الإدارة          — configuration (owner-only; several entries are
//                         `soon: true` and render as disabled with a
//                         «قريبًا» chip until we build the admin panels)
// -------------------------------------------------------------------------
type DsbRole = 'employee' | 'supervisor' | 'owner' | 'developer' | 'viewer' | 'deliverer'
type DsbNavItem = {
  href: string
  label: string                 // Arabic label — no translation key needed
  icon: typeof LayoutDashboard
  ownerOnly?: boolean
  /** When present, only roles listed here see the item. Takes precedence over hideFor. */
  showFor?: DsbRole[]
  /** When present, these roles do NOT see the item. */
  hideFor?: DsbRole[]
  soon?: boolean                // renders as disabled with «قريبًا» chip
}
type DsbNavGroup = {
  title: string
  items: DsbNavItem[]
  ownerOnly?: boolean           // whole group only visible to owners
}

// Grouped into 5 sections (per owner-facing reorg):
//   1. اليومي     — what everyone opens daily
//   2. المشاريع   — project-centric drill-down
//   3. السجلات    — tenant-wide browse lists (owner only — the dsb_role gates
//                  on the pages themselves back this up, the UI just hides)
//   4. التقارير   — generated outputs + archive
//   5. الإدارة    — one-time / rare config (owner only)
const DSB_GROUPS: DsbNavGroup[] = [
  {
    title: 'اليومي',
    items: [
      { href: '/app/disbursements',                    label: 'الرئيسية',       icon: LayoutDashboard },
      { href: '/app/disbursements/board',              label: 'لوحة المراحل',    icon: Inbox },
      // Only roles that actually upload see the upload action. Hiding it
      // from مسلِّم / مشاهد avoids confusing them with a button they can't use.
      { href: '/app/disbursements/new',                label: 'رفع وثيقة صرف', icon: UploadCloud, hideFor: ['deliverer', 'viewer'] },
      // «جاهز للتسليم» — dedicated list for the deliverer. Owners and
      // supervisors also see it for oversight; employees who upload also
      // benefit from seeing what's ready. Hidden from مشاهد (read-only).
      { href: '/app/disbursements/ready-for-delivery', label: 'جاهز للتسليم',    icon: PackageCheck, hideFor: ['viewer'] },
    ],
  },
  {
    title: 'المشاريع',
    items: [
      { href: '/app/disbursements/admin/projects', label: 'كل المشاريع', icon: FolderKanban },
    ],
  },
  {
    title: 'السجلات',
    ownerOnly: true,
    items: [
      { href: '/app/disbursements/documents',             label: 'سجل الوثائق', icon: FileText },
      { href: '/app/disbursements/admin/lists/payments',  label: 'الدفعات',     icon: Wallet },
      { href: '/app/disbursements/admin/lists/buyers',    label: 'المشترون',    icon: UsersRound },
      { href: '/app/disbursements/admin/lists/contracts', label: 'العقود',       icon: ScrollText },
      { href: '/app/disbursements/admin/lists/units',     label: 'الوحدات',      icon: Building2 },
    ],
  },
  {
    title: 'التقارير',
    // Group itself is visible to all DSB roles so staff can reach الأرشيف.
    // Only «تقرير المدير» is owner-locked — handled per-item below.
    items: [
      { href: '/app/disbursements/reports', label: 'تقرير المدير', icon: BarChart3, ownerOnly: true },
      { href: '/app/disbursements/archive', label: 'الأرشيف',      icon: Archive },
    ],
  },
  {
    title: 'الإدارة',
    ownerOnly: true,
    items: [
      { href: '/app/disbursements/admin',                 label: 'الموظفون والصلاحيات', icon: UserCog },
      { href: '/app/disbursements/admin/support-tickets', label: 'تذاكر الدعم',          icon: Ticket },
      { href: '/app/disbursements/admin/imports',         label: 'استيراد Excel',       icon: FileSpreadsheet },
      { href: '/app/disbursements/admin/settings/lists',  label: 'القوائم والنسب',       icon: ListChecks },
      { href: '/app/disbursements/admin/settings',        label: 'تهيئة النظام',         icon: Sliders },
      { href: '/app/disbursements/admin/settings/audit',  label: 'سجل التدقيق',          icon: History },
    ],
  },
]

function isActive(pathname: string, href: string) {
  // Strip query strings — nav items may include ?tab=… for tabbed sub-pages.
  const hrefPath = href.split('?')[0] ?? href
  if (hrefPath === '/app/hr')             return pathname === '/app/hr'
  if (hrefPath === '/app/dms')            return pathname === '/app/dms'
  if (hrefPath === '/app/crm')            return pathname === '/app/crm'
  if (hrefPath === '/app/escrow')         return pathname === '/app/escrow' || /^\/app\/escrow\/[^/]+$/.test(pathname)
  if (hrefPath === '/app/disbursements')  return pathname === '/app/disbursements'
  // The old "الإدارة" landing page still lives at /admin. Now that the
  // dedicated projects list lives at /admin/projects, keep that landing
  // item highlighted ONLY on its own routes — not on /admin/projects*,
  // /admin/settings*, /admin/lists*, etc. — since each of those has its
  // own nav item.
  if (hrefPath === '/app/disbursements/admin') {
    if (pathname === '/app/disbursements/admin') return true
    if (pathname.startsWith('/app/disbursements/admin/projects')) return false
    if (pathname.startsWith('/app/disbursements/admin/settings')) return false
    if (pathname.startsWith('/app/disbursements/admin/lists')) return false
    return pathname.startsWith('/app/disbursements/admin/')
  }
  return pathname === hrefPath || pathname.startsWith(hrefPath + '/')
}

/** Resolve which module the user is currently inside. */
function moduleFor(pathname: string): 'hr' | 'crm' | 'accounting' | 'dms' | 'escrow' | 'dsb' | 'picker' {
  if (pathname.startsWith('/app/hr'))             return 'hr'
  if (pathname.startsWith('/app/dms'))            return 'dms'
  if (pathname.startsWith('/app/crm'))            return 'crm'
  if (pathname.startsWith('/app/escrow'))         return 'escrow'
  if (pathname.startsWith('/app/disbursements'))  return 'dsb'
  if (pathname.startsWith('/app/accounting'))     return 'accounting'
  return 'picker'
}

export function Sidebar({
  counts,
  user,
  dsbProjects = [],
}: {
  counts: SidebarCounts
  user: SidebarUser
  /**
   * Projects the user can see in the disbursements module. Preloaded by
   * AppLayout so the sidebar can render a cascade under المشاريع without
   * its own fetch. Empty for non-DSB roles / non-DSB pages.
   */
  dsbProjects?: { id: string; name_ar: string }[]
}) {
  const pathname = usePathname() ?? '/app'
  const { t } = useLocale()
  const currentModule = moduleFor(pathname)
  // Mobile drawer state. On desktop (md+) the sidebar is always visible and
  // this state is ignored. On mobile, it's a slide-in drawer triggered by the
  // hamburger button rendered next to the brand on the page header.
  const [mobileOpen, setMobileOpen] = useState(false)
  // Auto-close the drawer whenever the route changes so navigating in mobile
  // doesn't leave the drawer covering the page.
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])
  // Lock body scroll while the drawer is open so iOS doesn't double-scroll.
  useEffect(() => {
    if (typeof document === 'undefined') return
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [mobileOpen])

  // The picker page (/app) gets a slimmer sidebar — no module nav, just the
  // brand header + sign-out. The user is choosing a module, not navigating
  // inside one.
  const showModuleNav = currentModule === 'hr' || currentModule === 'dms' || currentModule === 'crm' || currentModule === 'dsb'
  // Non-DSB modules still use the flat-list rendering path below.
  const items =
    currentModule === 'dms'    ? DMS_ITEMS :
    currentModule === 'crm'    ? CRM_ITEMS :
    currentModule === 'escrow' ? ESCROW_ITEMS :
    HR_ITEMS

  // Silence unused-vars TS warnings for icons still referenced by hidden
  // ESCROW_ITEMS placeholders (kept for future revival).
  void Landmark; void ShoppingBag; void Wallet; void ScrollText

  const moduleLabel: Record<typeof currentModule, StringKey> = {
    hr:         'app.module.hr.title',
    dms:        'app.module.dms.title',
    crm:        'app.module.crm.title',
    escrow:     'app.module.escrow.title',
    dsb:        'app.module.dsb.title',
    accounting: 'app.module.accounting.title',
    picker:     'app.module.switcher.firm',
  }

  return (
    <>
      {/* Mobile-only hamburger toggle. Fixed at the top-start corner (right
          in RTL, left in LTR) so it stays accessible while scrolling. Hidden
          when the drawer is open (the drawer has its own close X inside). */}
      <button
        type="button"
        aria-label="Open navigation"
        onClick={() => setMobileOpen(true)}
        // `start-3` is a logical property: right-3 under dir=rtl, left-3
        // under dir=ltr. Matches the sidebar's anchor side, so the
        // hamburger sits at the edge of the drawer on both languages.
        className={`md:hidden fixed top-3 start-3 z-50 inline-flex items-center justify-center w-10 h-10 rounded-lg bg-white border border-slate-200 shadow-sm text-slate-700 ${
          mobileOpen ? 'hidden' : ''
        }`}
      >
        <Menu className="w-5 h-5" aria-hidden="true" />
      </button>

      {/* Backdrop — only on mobile when drawer is open. Click anywhere to close. */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 z-40 bg-black/40"
          aria-hidden="true"
        />
      )}

      <aside
        // Logical properties throughout so RTL and LTR both work correctly:
        //   start-0  → right in RTL, left in LTR (drawer anchored to the
        //              same edge as the writing direction's leading edge)
        //   border-e → border on the trailing edge (opposite the anchor)
        //   translate-x for the closed state: `-translate-x-full` slides
        //   off to the LEFT (correct for LTR). Under RTL we need the
        //   OPPOSITE — the drawer sits on the right, so closed = slid to
        //   the right = `rtl:translate-x-full`.
        // On desktop (md:static) the sidebar joins the flex row and its
        // side is determined by plain flex + dir (see AppLayout).
        className={`bg-white border-e border-slate-200 flex flex-col
          fixed md:static inset-y-0 start-0 z-50 w-72 md:w-64 md:shrink-0 md:min-h-screen
          transition-transform duration-200 ease-out
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'}
          md:translate-x-0 rtl:md:translate-x-0`}
        aria-label="Primary"
      >
      {/* Brand + module switcher */}
      <div className="px-5 py-5 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Link href="/app" className="flex items-center gap-2 group" aria-label={t('app.module.switcher.back')}>
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-slate-900 text-white font-black text-sm">
              F
            </span>
            <span className="font-bold text-slate-900 group-hover:text-slate-700">
              {t('app.module.switcher.firm')}
            </span>
          </Link>
          {/* Mobile-only close button */}
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {currentModule !== 'picker' && (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200">
              {t(moduleLabel[currentModule])}
            </span>
            <Link
              href="/app"
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
              title={t('app.module.switcher.back')}
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="sr-only">{t('app.module.switcher.back')}</span>
            </Link>
          </div>
        )}
      </div>

      {showModuleNav ? (
        currentModule === 'dsb' ? (
          // Grouped rendering — only DSB uses this today. Other modules keep
          // the flat list below until we do the same treatment for them.
          <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
            {DSB_GROUPS.filter((g) => !g.ownerOnly || user.dsb_role === 'owner').map((group) => {
              const visibleItems = group.items.filter((it) => {
                if (it.ownerOnly && user.dsb_role !== 'owner') return false
                if (it.showFor && (!user.dsb_role || !it.showFor.includes(user.dsb_role as DsbRole))) return false
                if (it.hideFor && user.dsb_role && it.hideFor.includes(user.dsb_role as DsbRole)) return false
                return true
              })
              if (visibleItems.length === 0) return null
              return (
                <div key={group.title} className="space-y-1">
                  <div className="px-3 pt-2 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {group.title}
                  </div>
                  {visibleItems.map((item) => {
                    const active = !item.soon && isActive(pathname, item.href)
                    const Icon = item.icon
                    // "soon" items render as disabled rows with a chip so
                    // the client can see the roadmap without hitting 404s.
                    if (item.soon) {
                      return (
                        <div
                          key={item.label}
                          aria-disabled="true"
                          className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-400 cursor-not-allowed"
                          title="قيد التطوير"
                        >
                          <Icon className="w-5 h-5 shrink-0 text-slate-300" aria-hidden="true" />
                          <span className="flex-1 truncate">{item.label}</span>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200">
                            قريبًا
                          </span>
                        </div>
                      )
                    }
                    // Projects nav gets a cascade of the user's projects
                    // whenever they're inside any /projects* route. Rendering
                    // the disclosure only when on that route keeps the rail
                    // quiet everywhere else.
                    const isProjectsItem = item.href === '/app/disbursements/admin/projects'
                    const showCascade =
                      isProjectsItem &&
                      pathname.startsWith('/app/disbursements/admin/projects')
                    // Match the currently-open project by its id in the URL.
                    const activeProjectId = showCascade
                      ? (pathname.match(/\/projects\/([^/]+)/)?.[1] ?? null)
                      : null
                    return (
                      <div key={`${group.title}-${item.href}-${item.label}`}>
                        <Link
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition ${
                            active
                              ? 'bg-teal-50 text-teal-600'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-teal-600' : 'text-slate-500'}`} aria-hidden="true" />
                          <span className="flex-1 truncate">{item.label}</span>
                        </Link>
                        {showCascade && dsbProjects.length > 0 && (
                          <div className="mt-1 ps-8 pe-1 space-y-0.5 border-s border-slate-100 ms-5">
                            {dsbProjects.slice(0, 15).map((proj) => {
                              const projActive = activeProjectId === proj.id
                              const short = proj.name_ar.length > 20
                                ? proj.name_ar.slice(0, 20) + '…'
                                : proj.name_ar
                              return (
                                <Link
                                  key={proj.id}
                                  href={`/app/disbursements/admin/projects/${proj.id}`}
                                  aria-current={projActive ? 'page' : undefined}
                                  className={`block ps-3 pe-2 py-1.5 rounded-md text-xs truncate transition ${
                                    projActive
                                      ? 'bg-teal-50 text-teal-600 font-semibold'
                                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                  }`}
                                  title={proj.name_ar}
                                >
                                  {short}
                                </Link>
                              )
                            })}
                            {dsbProjects.length > 15 && (
                              <Link
                                href="/app/disbursements/admin/projects"
                                className="block ps-3 pe-2 py-1.5 rounded-md text-xs text-teal-600 hover:bg-slate-50 font-semibold"
                              >
                                عرض الكل ←
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </nav>
        ) : (
          <nav className="flex-1 px-3 py-4 space-y-1">
            {items.map((item) => {
              const active = isActive(pathname, item.href)
              const Icon = item.icon
              const count = item.countKey ? counts[item.countKey] : undefined
              const urgentCount = item.countKey === 'certs' || item.countKey === 'costs'
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active
                      ? 'bg-teal-50 text-teal-600'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-teal-600' : 'text-slate-500'}`} aria-hidden="true" />
                  <span className="flex-1 truncate">{t(item.labelKey)}</span>
                  {typeof count === 'number' && count > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[1.25rem] px-2 py-0.5 rounded-full text-xs font-semibold ${
                        urgentCount
                          ? 'bg-red-50 text-red-700'
                          : 'bg-gray-100 text-slate-700'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </Link>
              )
            })}
          </nav>
        )
      ) : (
        <div className="flex-1 px-5 py-6 text-xs text-slate-500 leading-relaxed">
          {/* Sidebar nav is module-scoped. On the picker page (/app) and on
              preview module pages we keep the rail clean. */}
        </div>
      )}

      <div className="px-4 py-4 border-t border-slate-200">
        <div className="mb-3 min-w-0">
          <div className="text-sm font-semibold text-slate-900 truncate">
            {user.full_name ?? '—'}
          </div>
          <div className="text-xs text-slate-500 truncate">
            {user.email ?? ''}
          </div>
        </div>
        <SignOutButton />
      </div>
    </aside>
    </>
  )
}
