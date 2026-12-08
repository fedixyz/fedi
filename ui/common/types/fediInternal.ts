import { ParseKeys } from 'i18next'
import { RequestInvoiceArgs } from 'webln'

import { InjectionMessageType } from '@fedi/injections/src'

import {
    CATALOG_URL_PROD,
    CATALOG_URL_PROD_LEGACY,
    CATALOG_URL_STAGING,
    COMMUNITY_TOOL_URL_PROD,
    COMMUNITY_TOOL_URL_STAGING,
} from '../constants/fedimods'
import { isDev, isExperimental } from '../utils/environment'
import { FediMod } from './fedimint'

export type EcashRequest = Omit<RequestInvoiceArgs, 'defaultMemo'> & {
    /**
     * Optional list of federation IDs the miniapp will accept ecash from.
     * The picker is filtered to the intersection with the user's joined
     * wallet federations; if there's no overlap the request is rejected.
     */
    federationIds?: string[]
    /**
     * Whether to embed the issuing federation's invite code in the ecash
     * token so that receivers who haven't joined can be onboarded. Defaults
     * to true.
     */
    includeInvite?: boolean
}

export type JoinedFederationSummary = {
    id: string
    name: string
    /**
     * Omitted when the federation has disabled sharing its invite code
     * (invite_codes_disabled in its metadata). Granting the viewFederations
     * permission does not override that federation-level opt-out.
     */
    inviteCode?: string
    iconUrl?: string
}

export type FediInternalVersion = 6

export type SaveFileEncoding = 'utf8' | 'base64'

export type SaveFileRequest = {
    filename: string
    mimeType: string
    contents: string
    /**
     * How `contents` is encoded. Defaults to `'utf8'`. Use `'base64'` for
     * binary files such as PDFs or images. Supported from version 6.
     */
    encoding?: SaveFileEncoding
}

export type SaveFileResult = 'saved' | 'cancelled'

export type InstallMiniAppRequest = Omit<FediMod, 'color'>

// https://www.notion.so/fedi21/Meta-Fields-Federations-Communities-Split-25ceb0892aa08027a92ecb006a3fa51b
// Stripped fedi: prefix as it's not needed
// Removed invite_code, since it gets added by the bridge
export type CommunityMeta = {
    welcome_message?: string
    name: string
    tos_url?: string
    federation_icon_url?: string
    invite_codes_disabled?: 'true' | 'false'
    new_members_disabled?: 'true' | 'false'
    preview_message?: string
    pinned_message?: string
    // Will get stringified before passing to the bridge
    default_group_chats?: string[]
    // Will get stringified before passing to the bridge
    fedimods?: {
        id: string
        title: string
        url: string
        imageUrl: string
    }[]
}

export type CreateCommunityRequest = CommunityMeta
export type EditCommunityRequest = {
    communityId: string
    editedCommunity: CommunityMeta
}
export type DeleteCommunityRequest = {
    communityId: string
}

// this matches the CacheMode type in react-native-webview/lib/WebViewTypes.d.ts
export type FediModCacheMode =
    | 'LOAD_DEFAULT'
    | 'LOAD_CACHE_ONLY'
    | 'LOAD_CACHE_ELSE_NETWORK'
    | 'LOAD_NO_CACHE'

export const miniAppPermissionTypes = [
    'manageCommunities',
    'manageInstalledMiniApps',
    'navigation',
    'viewFederations',
] as const
export type MiniAppPermissionType = (typeof miniAppPermissionTypes)[number]

// using a map allows us to distinguish between true (always allow), false (always deny), and undefined (ask every time)
export type RememberedPermissionsMap = Partial<
    Record<MiniAppPermissionType, boolean | undefined>
>
export type MiniAppPermissionsByUrlOrigin = {
    [urlOrigin: string]: RememberedPermissionsMap
}

export type MiniAppPermissionInfo = {
    displayNameTranslationKey: ParseKeys
    descriptionTranslationKey: ParseKeys
    iconName: string
}

export const MiniAppPermissionInfoLookup: Record<
    MiniAppPermissionType,
    MiniAppPermissionInfo
> = {
    manageCommunities: {
        descriptionTranslationKey:
            'feature.permissions.manage-communities-description',
        displayNameTranslationKey:
            'feature.permissions.manage-communities-display-name',
        iconName: 'Community',
    },
    manageInstalledMiniApps: {
        descriptionTranslationKey:
            'feature.permissions.manage-installed-mini-apps-description',
        displayNameTranslationKey:
            'feature.permissions.manage-installed-mini-apps-display-name',
        iconName: 'Download',
    },
    navigation: {
        descriptionTranslationKey: 'feature.permissions.navigation-description',
        displayNameTranslationKey:
            'feature.permissions.navigation-display-name',
        iconName: 'Globe',
    },
    viewFederations: {
        descriptionTranslationKey:
            'feature.permissions.view-federations-description',
        displayNameTranslationKey:
            'feature.permissions.view-federations-display-name',
        iconName: 'Federation',
    },
}

const NIGHTLY_PERMISSIONS: MiniAppPermissionsByUrlOrigin = {
    [CATALOG_URL_STAGING]: {
        manageInstalledMiniApps: true,
    },
    [COMMUNITY_TOOL_URL_STAGING]: {
        manageCommunities: true,
        navigation: true,
    },
}
// in dev locally running mini-apps have all permissions by default
// change as needed
const ALL_MINI_APP_PERMISSIONS_ENABLED: RememberedPermissionsMap =
    miniAppPermissionTypes.reduce((acc, permissionType) => {
        return {
            ...acc,
            [permissionType]: true,
        }
    }, {})

const DEV_PERMISSIONS: MiniAppPermissionsByUrlOrigin = {
    'http://localhost': { ...ALL_MINI_APP_PERMISSIONS_ENABLED },
    'http://localhost:3022': { ...ALL_MINI_APP_PERMISSIONS_ENABLED },
    'http://127.0.0.1': { ...ALL_MINI_APP_PERMISSIONS_ENABLED },
    'http://10.0.2.2:3022': { ...ALL_MINI_APP_PERMISSIONS_ENABLED }, // host for android emulator
    // so devs can use staging version of 1st party miniapps if they want
    ...NIGHTLY_PERMISSIONS,
}

// these are "first party" miniapps pre-authorized with certain default permissions
export const FIRST_PARTY_PERMISSIONS: MiniAppPermissionsByUrlOrigin = {
    [CATALOG_URL_PROD]: {
        manageInstalledMiniApps: true,
    },
    [COMMUNITY_TOOL_URL_PROD]: {
        manageCommunities: true,
        navigation: true,
    },
    ...(isExperimental() ? NIGHTLY_PERMISSIONS : {}),
    ...(isDev() ? DEV_PERMISSIONS : {}),
    // TODO: remove this after most users have upgraded to v26.3.
    // it is only needed so that users on < v26.3 can use the Add button to
    // add miniapps from the catalog
    [CATALOG_URL_PROD_LEGACY]: {
        manageInstalledMiniApps: true,
    },
}

export const INJECTION_HANDLERS_PERMISSIONS_MAP: Partial<{
    [T in InjectionMessageType]: MiniAppPermissionType[]
}> = {
    // handlers that should be protected behind permissions will be defined here
    [InjectionMessageType.fedi_createCommunity]: ['manageCommunities'],
    [InjectionMessageType.fedi_editCommunity]: ['manageCommunities'],
    [InjectionMessageType.fedi_deleteCommunity]: ['manageCommunities'],
    [InjectionMessageType.fedi_listCreatedCommunities]: ['manageCommunities'],
    [InjectionMessageType.fedi_joinCommunity]: ['manageCommunities'],
    [InjectionMessageType.fedi_refreshCommunities]: ['manageCommunities'],
    [InjectionMessageType.fedi_setSelectedCommunity]: ['manageCommunities'],
    [InjectionMessageType.fedi_selectPublicChats]: ['manageCommunities'],
    [InjectionMessageType.fedi_getInstalledMiniApps]: [
        'manageInstalledMiniApps',
    ],
    [InjectionMessageType.fedi_installMiniApp]: ['manageInstalledMiniApps'],
    [InjectionMessageType.fedi_navigateHome]: ['navigation'],
    [InjectionMessageType.fedi_previewMatrixRoom]: ['manageCommunities'],
    [InjectionMessageType.fedi_getJoinedFederations]: ['viewFederations'],
}
