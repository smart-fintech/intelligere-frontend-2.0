/**
 * Create Sub User.
 *
 *   ( ) User   the sub users - list, view, and Create Sub User (SubUserList)
 *   (o) Role   the company's roles - list, create, edit, delete (RoleList)
 *
 * An Accounting Professional gives no roles (see showsRoleField in
 * subUserService), so they get no switch and no Role view: the page is the
 * sub user list alone. Nor does anyone for an active company without roles
 * (showsRoleField - Multi Department and Purchase Inventory in its
 * `features`): Create Role and the role list are not shown, and no message
 * says why. A sub user has no user type of their own (SUB_USER_ROLE).
 */

import { useState } from 'react'
import { useSelector } from 'react-redux'
import { CREATE_SUB_USER_LINK } from '@/Constants/navigation'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { SUB_USER_ROLE } from '@/Services/Auth/accessService'
import { showsRoleField } from '@/Services/User/subUserService'
import { selectIsSubUser, selectUserType } from '@/Store/Slices/profileSlice'
import RoleList from '../Components/RoleList'
import SubUserList from '../Components/SubUserList'
import ViewSwitch from '@/Components/Common/ViewSwitch'

const TABS = [
  { value: 'user', label: 'User' },
  { value: 'role', label: 'Role' },
]

export default function CreateSubUser() {
  const [tab, setTab] = useState('user')
  const userType = useSelector(selectUserType)
  const subUser = useSelector(selectIsSubUser)
  const { activeCompany } = useActiveCompany()
  const withoutRoles = !showsRoleField(activeCompany, subUser ? SUB_USER_ROLE : userType)

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="space-y-1 lg:flex-1">
          <h1 className="text-xl font-semibold text-brand sm:text-2xl">
            {CREATE_SUB_USER_LINK.label}
          </h1>
          <p className="text-sm text-muted-foreground">
            {withoutRoles
              ? 'Give your team their own logins, with modules and permissions for each company.'
              : 'Give your team their own logins, with a role, modules and permissions for each company.'}
          </p>
        </div>

        {withoutRoles ? null : (
          <>
            <ViewSwitch
              options={TABS}
              value={tab}
              onValueChange={setTab}
              label="Create a user or a role"
              idPrefix="sub-user"
              className="shrink-0"
            />

            {/* Balances the left column so ViewSwitch stays horizontally centered */}
            <div className="hidden lg:block lg:flex-1" aria-hidden="true" />
          </>
        )}
      </div>

      {tab === 'role' && !withoutRoles ? <RoleList /> : <SubUserList />}
    </div>
  )
}
