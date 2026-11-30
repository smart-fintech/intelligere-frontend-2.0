/**
 * Create Sub User.
 *
 *   ( ) User   the sub users - list, view, and Create Sub User (SubUserList)
 *   (o) Role   the company's roles - list, create, edit, delete (RoleList)
 *
 * An Accounting Professional gives no roles (see showsRoleField in
 * subUserService), so they get no switch and no Role view: the page is the
 * sub user list alone.
 */

import { useState } from 'react'
import { useSelector } from 'react-redux'
import { CREATE_SUB_USER_LINK } from '@/Constants/navigation'
import { selectIsAccountingProfessional } from '@/Store/Slices/profileSlice'
import RoleList from '../Components/RoleList'
import SubUserList from '../Components/SubUserList'
import ViewSwitch from '@/Components/Common/ViewSwitch'

const TABS = [
  { value: 'user', label: 'User' },
  { value: 'role', label: 'Role' },
]

export default function CreateSubUser() {
  const [tab, setTab] = useState('user')
  const professional = useSelector(selectIsAccountingProfessional)

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="space-y-1 lg:flex-1">
          <h1 className="text-xl font-semibold text-brand sm:text-2xl">
            {CREATE_SUB_USER_LINK.label}
          </h1>
          <p className="text-sm text-muted-foreground">
            {professional
              ? 'Give your team their own logins, with modules and permissions for each company.'
              : 'Give your team their own logins, with a role, modules and permissions for each company.'}
          </p>
        </div>

        {professional ? null : (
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

      {tab === 'role' && !professional ? <RoleList /> : <SubUserList />}
    </div>
  )
}
