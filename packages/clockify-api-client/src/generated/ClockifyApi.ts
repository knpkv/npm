import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import type { SchemaError } from "effect/Schema"
import * as Schema from "effect/Schema"
import type * as HttpClient from "effect/http/HttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"

export type __ClientMultipartFile = globalThis.File | globalThis.Blob

export const __ClientMultipartFile = Schema.instanceOf(globalThis.Blob, { expected: "File | Blob" })

export type UploadFileResponseV1 = { readonly "name"?: string, readonly "url"?: string }

export const UploadFileResponseV1 = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "File name of the uploaded image" })), "url": Schema.optionalKey(Schema.String.annotate({ "description": "The URL of the uploaded image in the server" })) }).annotate({ "identifier": "UploadFileResponseV1" })

export type CustomFieldType = never

export const CustomFieldType = Schema.Never.annotate({ "identifier": "CustomFieldType" })

export type UserCustomFieldValueDtoV1 = { readonly "customFieldId"?: string, readonly "customFieldName"?: string, readonly "customFieldType"?: CustomFieldType, readonly "userId"?: string, readonly "value"?: Schema.Json }

export const UserCustomFieldValueDtoV1 = Schema.Struct({ "customFieldId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field identifier across the system." })), "customFieldName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field name." })), "customFieldType": Schema.optionalKey(CustomFieldType), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents custom field value." })) }).annotate({ "description": "Represents a list of value objects for user’s custom fields.", "identifier": "UserCustomFieldValueDtoV1" })

export type RateDtoV1 = { readonly "amount"?: number, readonly "currency"?: string }

export const RateDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency." })) }).annotate({ "description": "Represents a cost rate object.", "identifier": "RateDtoV1" })

export type HourlyRateDtoV1 = { readonly "amount"?: number, readonly "currency"?: string }

export const HourlyRateDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency." })) }).annotate({ "description": "Represents an hourly rate object.", "identifier": "HourlyRateDtoV1" })

export type MembershipDtoV1 = { readonly "costRate"?: RateDtoV1 | null, readonly "hourlyRate"?: HourlyRateDtoV1 | null, readonly "membershipStatus"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "membershipType"?: "WORKSPACE" | "PROJECT" | "USERGROUP", readonly "targetId"?: string, readonly "userId"?: string }

export const MembershipDtoV1 = Schema.Struct({ "costRate": Schema.optionalKey(Schema.Union([RateDtoV1, Schema.Null])), "hourlyRate": Schema.optionalKey(Schema.Union([HourlyRateDtoV1, Schema.Null])), "membershipStatus": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Represents a membership status enum." })), "membershipType": Schema.optionalKey(Schema.Literals(["WORKSPACE", "PROJECT", "USERGROUP"]).annotate({ "description": "Represents membership type enum." })), "targetId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents target identifier across the system." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })) }).annotate({ "description": "Represents a list of membership objects.", "identifier": "MembershipDtoV1" })

export type SummaryReportSettingsDtoV1 = { readonly "group": string, readonly "subgroup": string }

export const SummaryReportSettingsDtoV1 = Schema.Struct({ "group": Schema.String.check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "subgroup": Schema.String.check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "description": "Represents a summary report settings object.", "identifier": "SummaryReportSettingsDtoV1" })

export type UserSettingsDtoV1 = { readonly "alerts"?: boolean, readonly "approval"?: boolean, readonly "collapseAllProjectLists"?: boolean, readonly "dashboardPinToTop"?: boolean, readonly "dashboardSelection"?: "ME" | "TEAM", readonly "dashboardViewType"?: "PROJECT" | "BILLABILITY", readonly "dateFormat": string, readonly "groupSimilarEntriesDisabled"?: boolean, readonly "invoiceReminders"?: boolean, readonly "isCompactViewOn"?: boolean, readonly "lang"?: string, readonly "longRunning"?: boolean, readonly "multiFactorEnabled"?: boolean, readonly "myStartOfDay"?: string, readonly "onboarding"?: boolean, readonly "projectListCollapse"?: number, readonly "projectPickerTaskFilter"?: boolean, readonly "pto"?: boolean, readonly "reminders"?: boolean, readonly "scheduledReports"?: boolean, readonly "scheduling"?: boolean, readonly "sendNewsletter"?: boolean, readonly "showOnlyWorkingDays"?: boolean, readonly "summaryReportSettings"?: SummaryReportSettingsDtoV1, readonly "theme"?: "DARK" | "DEFAULT", readonly "timeFormat": "HOUR12" | "HOUR24", readonly "timeTrackingManual"?: boolean, readonly "timeZone": string, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyUpdates"?: boolean }

export const UserSettingsDtoV1 = Schema.Struct({ "alerts": Schema.optionalKey(Schema.Boolean), "approval": Schema.optionalKey(Schema.Boolean), "collapseAllProjectLists": Schema.optionalKey(Schema.Boolean), "dashboardPinToTop": Schema.optionalKey(Schema.Boolean), "dashboardSelection": Schema.optionalKey(Schema.Literals(["ME", "TEAM"])), "dashboardViewType": Schema.optionalKey(Schema.Literals(["PROJECT", "BILLABILITY"])), "dateFormat": Schema.String.annotate({ "description": "Represents a date format." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "groupSimilarEntriesDisabled": Schema.optionalKey(Schema.Boolean), "invoiceReminders": Schema.optionalKey(Schema.Boolean), "isCompactViewOn": Schema.optionalKey(Schema.Boolean), "lang": Schema.optionalKey(Schema.String), "longRunning": Schema.optionalKey(Schema.Boolean), "multiFactorEnabled": Schema.optionalKey(Schema.Boolean), "myStartOfDay": Schema.optionalKey(Schema.String), "onboarding": Schema.optionalKey(Schema.Boolean), "projectListCollapse": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "projectPickerTaskFilter": Schema.optionalKey(Schema.Boolean), "pto": Schema.optionalKey(Schema.Boolean), "reminders": Schema.optionalKey(Schema.Boolean), "scheduledReports": Schema.optionalKey(Schema.Boolean), "scheduling": Schema.optionalKey(Schema.Boolean), "sendNewsletter": Schema.optionalKey(Schema.Boolean), "showOnlyWorkingDays": Schema.optionalKey(Schema.Boolean), "summaryReportSettings": Schema.optionalKey(SummaryReportSettingsDtoV1), "theme": Schema.optionalKey(Schema.Literals(["DARK", "DEFAULT"])), "timeFormat": Schema.Literals(["HOUR12", "HOUR24"]).annotate({ "description": "Represents a time format enum." }), "timeTrackingManual": Schema.optionalKey(Schema.Boolean), "timeZone": Schema.String.annotate({ "description": "Represents a valid timezone ID" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "weeklyUpdates": Schema.optionalKey(Schema.Boolean) }).annotate({ "description": "Represents user settings object.", "identifier": "UserSettingsDtoV1" })

export type AccountStatus = "ACTIVE" | "PENDING_EMAIL_VERIFICATION" | "DELETED" | "NOT_REGISTERED" | "LIMITED" | "LIMITED_DELETED"

export const AccountStatus = Schema.Literals(["ACTIVE", "PENDING_EMAIL_VERIFICATION", "DELETED", "NOT_REGISTERED", "LIMITED", "LIMITED_DELETED"]).annotate({ "description": "Represents account status enum.", "identifier": "AccountStatus" })

export type UserDtoV1 = { readonly "activeWorkspace"?: string, readonly "customFields"?: globalThis.ReadonlyArray<UserCustomFieldValueDtoV1>, readonly "defaultWorkspace"?: string, readonly "email": string, readonly "id": string, readonly "memberships"?: globalThis.ReadonlyArray<MembershipDtoV1>, readonly "name": string, readonly "profilePicture"?: string, readonly "settings"?: UserSettingsDtoV1, readonly "status"?: AccountStatus }

export const UserDtoV1 = Schema.Struct({ "activeWorkspace": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's active workspace identifier across the system." })), "customFields": Schema.optionalKey(Schema.Array(UserCustomFieldValueDtoV1).annotate({ "description": "Represents a list of value objects for user’s custom fields." })), "defaultWorkspace": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user default workspace identifier across the system." })), "email": Schema.String.annotate({ "description": "Represents email address of the user." }), "id": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "memberships": Schema.optionalKey(Schema.Array(MembershipDtoV1).annotate({ "description": "Represents a list of membership objects." })), "name": Schema.String.annotate({ "description": "Represents name of the user." }), "profilePicture": Schema.optionalKey(Schema.String.annotate({ "description": "Represents profile image path of the user." })), "settings": Schema.optionalKey(UserSettingsDtoV1), "status": Schema.optionalKey(AccountStatus) }).annotate({ "identifier": "UserDtoV1" })

export type CurrencyWithDefaultInfoDtoV1 = { readonly "code"?: string, readonly "id"?: string, readonly "isDefault"?: boolean }

export const CurrencyWithDefaultInfoDtoV1 = Schema.Struct({ "code": Schema.optionalKey(Schema.String.annotate({ "description": "Represents currency code." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents currency identifier across the system." })), "isDefault": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether curency should be set as default." })) }).annotate({ "description": "Represents currency with default info object.", "identifier": "CurrencyWithDefaultInfoDtoV1" })

export type WorkspaceSubdomainDtoV1 = { readonly "enabled"?: boolean, readonly "name"?: string | null }

export const WorkspaceSubdomainDtoV1 = Schema.Struct({ "enabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether subdomain is enabled on workspace" })), "name": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents subdomain name" })) }).annotate({ "description": "Represents the workspace subdomain", "identifier": "WorkspaceSubdomainDtoV1" })

export type WorkspaceDtoV1 = { readonly "cakeOrganizationId"?: string, readonly "costRate"?: RateDtoV1, readonly "currencies"?: globalThis.ReadonlyArray<CurrencyWithDefaultInfoDtoV1>, readonly "featureSubscriptionType"?: string, readonly "features"?: globalThis.ReadonlyArray<string>, readonly "hourlyRate"?: HourlyRateDtoV1, readonly "id": string, readonly "imageUrl"?: string, readonly "memberships"?: globalThis.ReadonlyArray<MembershipDtoV1>, readonly "name": string, readonly "subdomain"?: WorkspaceSubdomainDtoV1, readonly "workspaceSettings"?: { readonly [x: string]: Schema.Json } }

export const WorkspaceDtoV1 = Schema.Struct({ "cakeOrganizationId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the Cake organization identifier across the system." })), "costRate": Schema.optionalKey(RateDtoV1), "currencies": Schema.optionalKey(Schema.Array(CurrencyWithDefaultInfoDtoV1).annotate({ "description": "Represents currency with default info object." })), "featureSubscriptionType": Schema.optionalKey(Schema.String.annotate({ "description": "The workspace's subscription plan, e.g. FREE_2026. The upstream spec references FeaturePlan, an object, but the API returns this string; it is left open because Clockify adds plan names." })), "features": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "description": "The workspace's enabled features, e.g. TIME_TRACKING. The upstream spec references Feature, which has no type, but the API returns these strings; they are left open because Clockify adds features." })), "hourlyRate": Schema.optionalKey(HourlyRateDtoV1), "id": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "imageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an image url." })), "memberships": Schema.optionalKey(Schema.Array(MembershipDtoV1).annotate({ "description": "Represents a list of membership objects." })), "name": Schema.String.annotate({ "description": "Represents workspace name." }), "subdomain": Schema.optionalKey(WorkspaceSubdomainDtoV1), "workspaceSettings": Schema.optionalKey(Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" })).annotate({ "description": "Workspace settings, not modelled: the upstream schema disagrees with live responses on many nullable and enum fields." })) }).annotate({ "identifier": "WorkspaceDtoV1" })

export type CreateWorkspaceRequestV1 = { readonly "name"?: string, readonly "organizationId"?: string }

export const CreateWorkspaceRequestV1 = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(50).annotate({ "expected": "a string with at most 50 code points" }))), "organizationId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the Cake organization identifier across the system." })) }).annotate({ "identifier": "CreateWorkspaceRequestV1" })

export type WebhookEventTriggerSourceType = never

export const WebhookEventTriggerSourceType = Schema.Never.annotate({ "identifier": "WebhookEventTriggerSourceType" })

export type WebhookEventType = never

export const WebhookEventType = Schema.Never.annotate({ "identifier": "WebhookEventType" })

export type WebhookDtoV1 = { readonly "authToken"?: string, readonly "deliveryEnabled"?: boolean, readonly "disabledReasons"?: globalThis.ReadonlyArray<"DELIVERY_FAILURES" | "PLAN_DOWNGRADE" | "PERMISSIONS_LOST">, readonly "enabled"?: boolean, readonly "id"?: string, readonly "name"?: string, readonly "planEnabled"?: boolean, readonly "triggerSource"?: globalThis.ReadonlyArray<string>, readonly "triggerSourceType"?: WebhookEventTriggerSourceType, readonly "url"?: string, readonly "userId"?: string, readonly "webhookEvent"?: WebhookEventType, readonly "workspaceId"?: string }

export const WebhookDtoV1 = Schema.Struct({ "authToken": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an authentication token." })), "deliveryEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether webhook delivery is enabled or not. It can be disabled if delivery failed for too many times. Deprecated: use disabledReasons." })), "disabledReasons": Schema.optionalKey(Schema.Array(Schema.Literals(["DELIVERY_FAILURES", "PLAN_DOWNGRADE", "PERMISSIONS_LOST"]).annotate({ "description": "A list of reasons why the webhook is disabled. If empty, the webhook is fully enabled." })).annotate({ "description": "A list of reasons why the webhook is disabled. If empty, the webhook is fully enabled." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "enabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether webhook is enabled or not. Deprecated: use disabledReasons." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents webhook identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents webhook name." })), "planEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether webhook is supported by current plan. It can be disabled if number of webhooks exceeds plan limit or if the feature is not supported on current plan. Deprecated: use disabledReasons." })), "triggerSource": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of trigger sources." })).annotate({ "description": "Represents a list of trigger sources." })), "triggerSourceType": Schema.optionalKey(WebhookEventTriggerSourceType), "url": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "webhookEvent": Schema.optionalKey(WebhookEventType), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "WebhookDtoV1" })

export type WebhooksDtoV1 = { readonly "webhooks"?: globalThis.ReadonlyArray<WebhookDtoV1>, readonly "workspaceWebhookCount"?: number }

export const WebhooksDtoV1 = Schema.Struct({ "webhooks": Schema.optionalKey(Schema.Array(WebhookDtoV1).annotate({ "description": "Represents a list of webhook objects for the workspace." })), "workspaceWebhookCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents number of webhooks for the workspace.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "WebhooksDtoV1" })

export type ApprovalRequestCreatorDtoV1 = { readonly "userEmail"?: string, readonly "userId"?: string, readonly "userName"?: string }

export const ApprovalRequestCreatorDtoV1 = Schema.Struct({ "userEmail": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user email." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user name." })) }).annotate({ "description": "Represents approval request creator object.", "identifier": "ApprovalRequestCreatorDtoV1" })

export type DateRangeDto = { readonly "end"?: string, readonly "start"?: string }

export const DateRangeDto = Schema.Struct({ "end": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "start": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })) }).annotate({ "description": "Represents date range object.", "identifier": "DateRangeDto" })

export type ApprovalRequestOwnerDtoV1 = { readonly "startOfWeek"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "timeZone"?: string, readonly "userId"?: string, readonly "userName"?: string }

export const ApprovalRequestOwnerDtoV1 = Schema.Struct({ "startOfWeek": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time zone." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user name." })) }).annotate({ "description": "Represents approval request owner object.", "identifier": "ApprovalRequestOwnerDtoV1" })

export type ApprovalRequestStatusDtoV1 = { readonly "currentApprovalLevel"?: number, readonly "note"?: string, readonly "state"?: "WITHDRAWN_SUBMISSION" | "WITHDRAWN_APPROVAL" | "REJECTED" | "APPROVED" | "PENDING", readonly "updatedAt"?: string, readonly "updatedBy"?: string, readonly "updatedByUserName"?: string }

export const ApprovalRequestStatusDtoV1 = Schema.Struct({ "currentApprovalLevel": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an approval request current approval level.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an approval requesst note." })), "state": Schema.optionalKey(Schema.Literals(["WITHDRAWN_SUBMISSION", "WITHDRAWN_APPROVAL", "REJECTED", "APPROVED", "PENDING"]).annotate({ "description": "Represents approval state enum." })), "updatedAt": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "updatedBy": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "updatedByUserName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user name." })) }).annotate({ "description": "Represents approval request status object.", "identifier": "ApprovalRequestStatusDtoV1" })

export type ApprovalRequestDtoV1 = { readonly "creator"?: ApprovalRequestCreatorDtoV1, readonly "dateRange"?: DateRangeDto, readonly "id"?: string, readonly "owner"?: ApprovalRequestOwnerDtoV1, readonly "status"?: ApprovalRequestStatusDtoV1, readonly "type"?: string, readonly "workspaceId"?: string }

export const ApprovalRequestDtoV1 = Schema.Struct({ "creator": Schema.optionalKey(ApprovalRequestCreatorDtoV1), "dateRange": Schema.optionalKey(DateRangeDto), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents approval request identifier across the workspace." })), "owner": Schema.optionalKey(ApprovalRequestOwnerDtoV1), "status": Schema.optionalKey(ApprovalRequestStatusDtoV1), "type": Schema.optionalKey(Schema.String.annotate({ "description": "Represents approval request type." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents a valid approval request data transfer object.", "identifier": "ApprovalRequestDtoV1" })

export type RateDto = { readonly "amount"?: number, readonly "currency"?: string }

export const RateDto = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency." })) }).annotate({ "description": "Represents hourly rate object.", "identifier": "RateDto" })

export type CustomFieldValueDto = { readonly "customFieldId"?: string, readonly "sourceType"?: "WORKSPACE" | "PROJECT" | "TIMEENTRY", readonly "timeEntryId"?: string, readonly "value"?: Schema.Json }

export const CustomFieldValueDto = Schema.Struct({ "customFieldId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field identifier across the system." })), "sourceType": Schema.optionalKey(Schema.Literals(["WORKSPACE", "PROJECT", "TIMEENTRY"]).annotate({ "description": "Represents a custom field value source type." })), "timeEntryId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry identifier across the system." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents custom field value." })) }).annotate({ "description": "Represents a list of custom field value objects.", "identifier": "CustomFieldValueDto" })

export type ProjectInfoDto = { readonly "clientId"?: string, readonly "clientName"?: string, readonly "color"?: string, readonly "id"?: string, readonly "name"?: string }

export const ProjectInfoDto = Schema.Struct({ "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name." })), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project name." })) }).annotate({ "description": "Represents a project info object.", "identifier": "ProjectInfoDto" })

export type TagDto = { readonly "archived": boolean, readonly "id": string, readonly "name": string, readonly "workspaceId": string }

export const TagDto = Schema.Struct({ "archived": Schema.Boolean.annotate({ "description": "Indicates whether tag is archived or not." }), "id": Schema.String.annotate({ "description": "Represents tag identifier across the system." }), "name": Schema.String.annotate({ "description": "Represents tag name." }), "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) }).annotate({ "description": "Represents a list of tag objects.", "identifier": "TagDto" })

export type TaskInfoDto = { readonly "id"?: string, readonly "name"?: string }

export const TaskInfoDto = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task name." })) }).annotate({ "description": "Represents a project info object.", "identifier": "TaskInfoDto" })

export type TimeIntervalDto = { readonly "duration"?: string | null, readonly "end"?: string | null, readonly "offsetEnd"?: number, readonly "offsetStart"?: number, readonly "start": string, readonly "timeZone"?: string, readonly "zonedEnd"?: string, readonly "zonedStart"?: string }

export const TimeIntervalDto = Schema.Struct({ "duration": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null])), "end": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "format": "date-time" })), "offsetEnd": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "offsetStart": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "start": Schema.String.annotate({ "format": "date-time" }), "timeZone": Schema.optionalKey(Schema.String), "zonedEnd": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "zonedStart": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })) }).annotate({ "description": "Represents a time interval object.", "identifier": "TimeIntervalDto" })

export type TimeEntryInfoDto = { readonly "amount"?: number, readonly "approvalRequestId"?: string, readonly "billable"?: boolean, readonly "costRate"?: RateDto, readonly "customFieldValues"?: globalThis.ReadonlyArray<CustomFieldValueDto>, readonly "description"?: string, readonly "hourlyRate"?: RateDto, readonly "id"?: string, readonly "isLocked"?: boolean, readonly "project"?: ProjectInfoDto, readonly "tags"?: globalThis.ReadonlyArray<TagDto>, readonly "task"?: TaskInfoDto, readonly "timeInterval"?: TimeIntervalDto, readonly "type"?: "REGULAR" | "BREAK" | "HOLIDAY" | "TIME_OFF" }

export const TimeEntryInfoDto = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Indicates billable amount.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "approvalRequestId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents approval identifier across the system." })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time entry is billable or not." })), "costRate": Schema.optionalKey(RateDto), "customFieldValues": Schema.optionalKey(Schema.Array(CustomFieldValueDto).annotate({ "description": "Represents a list of custom field value objects." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry description." })), "hourlyRate": Schema.optionalKey(RateDto), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry identifier across the system." })), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time entry is locked or not." })), "project": Schema.optionalKey(ProjectInfoDto), "tags": Schema.optionalKey(Schema.Array(TagDto).annotate({ "description": "Represents a list of tag objects." })), "task": Schema.optionalKey(TaskInfoDto), "timeInterval": Schema.optionalKey(TimeIntervalDto), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents a time entry type enum." })) }).annotate({ "description": "Represents a list of time entry info data transfer objects.", "identifier": "TimeEntryInfoDto" })

export type ExpenseCategoryDto = { readonly "archived"?: boolean, readonly "hasUnitPrice"?: boolean, readonly "id"?: string, readonly "name"?: string, readonly "priceInCents"?: number, readonly "unit"?: string, readonly "workspaceId"?: string }

export const ExpenseCategoryDto = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag that indicates whether the expense category is archived or not." })), "hasUnitPrice": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether expense category has unit price or none." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category name." })), "priceInCents": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents price in cents as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "unit": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category unit." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents an expense category object.", "identifier": "ExpenseCategoryDto" })

export type ExpenseHydratedDto = { readonly "approvalRequestId"?: string, readonly "approvalStatus"?: "PENDING" | "APPROVED" | "UNSUBMITTED" | "REJECTED" | "WITHDRAWN_APPROVAL" | "WITHDRAWN_SUBMISSION", readonly "billable"?: boolean, readonly "category"?: ExpenseCategoryDto, readonly "currency"?: string, readonly "currentApprovalLevel"?: number, readonly "date"?: string, readonly "detailedApprovalStatus"?: "PENDING" | "APPROVED" | "UNSUBMITTED" | "REJECTED" | "WITHDRAWN_APPROVAL" | "WITHDRAWN_SUBMISSION", readonly "fileId"?: string, readonly "fileName"?: string, readonly "fileUrl"?: string, readonly "id"?: string, readonly "isLocked"?: boolean, readonly "locked"?: boolean, readonly "notes"?: string, readonly "project"?: ProjectInfoDto, readonly "quantity"?: number, readonly "task"?: TaskInfoDto, readonly "total"?: number, readonly "userId"?: string, readonly "workspaceId"?: string }

export const ExpenseHydratedDto = Schema.Struct({ "approvalRequestId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents approval request identifier across the system." })), "approvalStatus": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "UNSUBMITTED", "REJECTED", "WITHDRAWN_APPROVAL", "WITHDRAWN_SUBMISSION"]).annotate({ "description": "Represents the approval status of the expense" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "category": Schema.optionalKey(ExpenseCategoryDto), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency." })), "currentApprovalLevel": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the approval level the expense is currently in", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format." })), "detailedApprovalStatus": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "UNSUBMITTED", "REJECTED", "WITHDRAWN_APPROVAL", "WITHDRAWN_SUBMISSION"]).annotate({ "description": "Represents a detailed approval status of the expense" })), "fileId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file identifier across the system." })), "fileName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file name." })), "fileUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file URL." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense identifier across the system." })), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "locked": Schema.optionalKey(Schema.Boolean), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." })), "project": Schema.optionalKey(ProjectInfoDto), "quantity": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense quantity as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "task": Schema.optionalKey(TaskInfoDto), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense total as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents a list of expense hydrated data transfer objects.", "identifier": "ExpenseHydratedDto" })

export type ApprovalDetailsDtoV1 = { readonly "approvalRequest"?: ApprovalRequestDtoV1, readonly "approvedTime"?: string, readonly "billableAmount"?: number, readonly "billableTime"?: string, readonly "breakTime"?: string, readonly "costAmount"?: number, readonly "entries"?: globalThis.ReadonlyArray<TimeEntryInfoDto>, readonly "expenseTotal"?: number, readonly "expenses"?: globalThis.ReadonlyArray<ExpenseHydratedDto>, readonly "pendingTime"?: string, readonly "trackedTime"?: string }

export const ApprovalDetailsDtoV1 = Schema.Struct({ "approvalRequest": Schema.optionalKey(ApprovalRequestDtoV1), "approvedTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration." })), "billableAmount": Schema.optionalKey(Schema.Number.annotate({ "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "billableTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration." })), "breakTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration." })), "costAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "entries": Schema.optionalKey(Schema.Array(TimeEntryInfoDto).annotate({ "description": "Represents a list of time entry info data transfer objects." })), "expenseTotal": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "expenses": Schema.optionalKey(Schema.Array(ExpenseHydratedDto).annotate({ "description": "Represents a list of expense hydrated data transfer objects." })), "pendingTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration." })), "trackedTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration." })) }).annotate({ "identifier": "ApprovalDetailsDtoV1" })

export type CreateApprovalRequest = { readonly "period"?: "WEEKLY" | "SEMI_MONTHLY" | "MONTHLY", readonly "periodStart": string, readonly "type"?: string }

export const CreateApprovalRequest = Schema.Struct({ "period": Schema.optionalKey(Schema.Literals(["WEEKLY", "SEMI_MONTHLY", "MONTHLY"]).annotate({ "description": "Specifies the approval period. It has to match the workspace approval period setting." })), "periodStart": Schema.String.annotate({ "description": "Specifies an approval period start date in yyyy-MM-ddThh:mm:ssZ format." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "type": Schema.optionalKey(Schema.String.check(Schema.isPattern(new globalThis.RegExp("TIMESHEET|EXPENSE", "u")).annotate({ "expected": "a string matching the RegExp TIMESHEET|EXPENSE" }))) }).annotate({ "identifier": "CreateApprovalRequest" })

export type CreateApprovalRequestNoType = { readonly "period"?: "WEEKLY" | "SEMI_MONTHLY" | "MONTHLY", readonly "periodStart": string }

export const CreateApprovalRequestNoType = Schema.Struct({ "period": Schema.optionalKey(Schema.Literals(["WEEKLY", "SEMI_MONTHLY", "MONTHLY"]).annotate({ "description": "Specifies the approval period. It has to match the workspace approval period setting." })), "periodStart": Schema.String.annotate({ "description": "Specifies an approval period start date in yyyy-MM-ddThh:mm:ssZ format." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "CreateApprovalRequestNoType" })

export type UpdateApprovalRequest = { readonly "note"?: string, readonly "state": "WITHDRAWN_SUBMISSION" | "WITHDRAWN_APPROVAL" | "REJECTED" | "APPROVED" | "PENDING" }

export const UpdateApprovalRequest = Schema.Struct({ "note": Schema.optionalKey(Schema.String.annotate({ "description": "Additional notes for the approval request." })), "state": Schema.Literals(["WITHDRAWN_SUBMISSION", "WITHDRAWN_APPROVAL", "REJECTED", "APPROVED", "PENDING"]).annotate({ "description": "Specifies the approval state to set." }) }).annotate({ "identifier": "UpdateApprovalRequest" })

export type ClientWithCurrencyDtoV1 = { readonly "address"?: string, readonly "archived"?: boolean, readonly "ccEmails"?: globalThis.ReadonlyArray<string>, readonly "currencyCode"?: string, readonly "currencyId"?: string, readonly "email"?: string, readonly "id"?: string, readonly "name"?: string, readonly "note"?: string, readonly "workspaceId"?: string }

export const ClientWithCurrencyDtoV1 = Schema.Struct({ "address": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client's address." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether a client is archived or not." })), "ccEmails": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents additional emails for sending invoices." })).annotate({ "description": "Represents additional emails for sending invoices." })), "currencyCode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client currency code." })), "currencyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents currency identifier across the system." })), "email": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client email." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents saved notes for the client." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "ClientWithCurrencyDtoV1" })

export type CreateClientRequestV1 = { readonly "address"?: string, readonly "email"?: string, readonly "name"?: string, readonly "note"?: string }

export const CreateClientRequestV1 = Schema.Struct({ "address": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client's address." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "email": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client email.", "format": "email" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents additional notes for the client." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))) }).annotate({ "identifier": "CreateClientRequestV1" })

export type UpdateClientRequestV1 = { readonly "address"?: string, readonly "archived"?: boolean, readonly "ccEmails"?: globalThis.ReadonlyArray<string>, readonly "currencyId"?: string, readonly "email"?: string, readonly "name"?: string, readonly "note"?: string }

export const UpdateClientRequestV1 = Schema.Struct({ "address": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client's address." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates if client will be archived or not." })), "ccEmails": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "format": "email" })).check(Schema.isMinLength(0).annotate({ "expected": "a value with a length of at least 0" })).check(Schema.isMaxLength(3).annotate({ "expected": "a value with a length of at most 3" }))), "currencyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency identifier across the system." })), "email": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client email.", "format": "email" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents additional notes for the client." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))) }).annotate({ "identifier": "UpdateClientRequestV1" })

export type ClientDtoV1 = { readonly "address"?: string, readonly "archived"?: boolean, readonly "ccEmails"?: globalThis.ReadonlyArray<string>, readonly "currencyId"?: string, readonly "email"?: string, readonly "id"?: string, readonly "name"?: string, readonly "note"?: string, readonly "workspaceId"?: string }

export const ClientDtoV1 = Schema.Struct({ "address": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client's address." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether a client is archived or not." })), "ccEmails": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents additional emails for sending invoices." })).annotate({ "description": "Represents additional emails for sending invoices." })), "currencyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents currency identifier across the system." })), "email": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client email." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents saved notes for the client." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "ClientDtoV1" })

export type CostRateRequestV1 = { readonly "amount": number, readonly "includeApproved"?: boolean, readonly "since"?: string }

export const CostRateRequestV1 = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "includeApproved": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents if approved time entries' rates should be updated." })), "since": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date and time in yyyy-MM-ddThh:mm:ssZ format." })) }).annotate({ "identifier": "CostRateRequestV1" })

export type CustomFieldDefaultValuesDtoV1 = { readonly "projectId"?: string, readonly "status"?: string, readonly "value"?: Schema.Json }

export const CustomFieldDefaultValuesDtoV1 = Schema.Struct({ "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "status": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field status" })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's default value" })) }).annotate({ "description": "Represents a list of custom field default values data transfer objects.", "identifier": "CustomFieldDefaultValuesDtoV1" })

export type CustomFieldDtoV1 = { readonly "allowedValues"?: globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "entityType"?: string, readonly "id"?: string, readonly "name"?: string, readonly "onlyAdminCanEdit"?: boolean, readonly "placeholder"?: string, readonly "projectDefaultValues"?: globalThis.ReadonlyArray<CustomFieldDefaultValuesDtoV1>, readonly "required"?: boolean, readonly "status"?: string, readonly "type"?: string, readonly "workspaceDefaultValue"?: Schema.Json, readonly "workspaceId"?: string }

export const CustomFieldDtoV1 = Schema.Struct({ "allowedValues": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of custom field's allowed values." })).annotate({ "description": "Represents a list of custom field's allowed values." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field description." })), "entityType": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field entity type" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field name." })), "onlyAdminCanEdit": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether custom field is modifiable only by admin users." })), "placeholder": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field placeholder value." })), "projectDefaultValues": Schema.optionalKey(Schema.Array(CustomFieldDefaultValuesDtoV1).annotate({ "description": "Represents a list of custom field default values data transfer objects." })), "required": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether custom field is mandatory or not." })), "status": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field status" })), "type": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field type." })), "workspaceDefaultValue": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's default value in the workspace." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "CustomFieldDtoV1" })

export type CustomFieldRequestV1 = { readonly "allowedValues"?: globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "entityType"?: "TIMEENTRY" | "USER", readonly "name": string, readonly "onlyAdminCanEdit"?: boolean, readonly "placeholder"?: string, readonly "status"?: "INACTIVE" | "VISIBLE" | "INVISIBLE", readonly "type": "TXT" | "NUMBER" | "DROPDOWN_SINGLE" | "DROPDOWN_MULTIPLE" | "CHECKBOX" | "LINK", readonly "workspaceDefaultValue"?: Schema.Json }

export const CustomFieldRequestV1 = Schema.Struct({ "allowedValues": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of custom field's allowed values." })).annotate({ "description": "Represents a list of custom field's allowed values." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field description." })), "entityType": Schema.optionalKey(Schema.Literals(["TIMEENTRY", "USER"]).annotate({ "description": "Represents custom field entity type" })), "name": Schema.String.annotate({ "description": "Represents custom field name." }), "onlyAdminCanEdit": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether custom field is modifiable only by admin users." })), "placeholder": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field placeholder value." })), "status": Schema.optionalKey(Schema.Literals(["INACTIVE", "VISIBLE", "INVISIBLE"]).annotate({ "description": "Represents custom field status" })), "type": Schema.Literals(["TXT", "NUMBER", "DROPDOWN_SINGLE", "DROPDOWN_MULTIPLE", "CHECKBOX", "LINK"]).annotate({ "description": "Represents custom field type." }), "workspaceDefaultValue": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's default value in the workspace.<li>if type = NUMBER, then value must be a number</li><li>if type = DROPDOWN_MULTIPLE, value must be a list</li><li>if type = CHECKBOX, value must be true/false</li><li>otherwise any string</li>" })) }).annotate({ "identifier": "CustomFieldRequestV1" })

export type UpdateCustomFieldRequestV1 = { readonly "allowedValues"?: globalThis.ReadonlyArray<string>, readonly "description"?: string, readonly "name": string, readonly "onlyAdminCanEdit"?: boolean, readonly "placeholder"?: string, readonly "required"?: boolean, readonly "status"?: "INACTIVE" | "VISIBLE" | "INVISIBLE", readonly "type"?: "TXT" | "NUMBER" | "DROPDOWN_SINGLE" | "DROPDOWN_MULTIPLE" | "CHECKBOX" | "LINK", readonly "workspaceDefaultValue"?: Schema.Json }

export const UpdateCustomFieldRequestV1 = Schema.Struct({ "allowedValues": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of custom field's allowed values. If field type is not `DROPDOWN_SINGLE` or `DROPDOWN_MULTIPLE`, the values provided will be ignored by the server." })).annotate({ "description": "Represents a list of custom field's allowed values. If field type is not `DROPDOWN_SINGLE` or `DROPDOWN_MULTIPLE`, the values provided will be ignored by the server." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a custom field description.<br/>If this field is not included in the payload,it will automatically be set to `null`" })), "name": Schema.String.annotate({ "description": "Represents a custom field name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(250).annotate({ "expected": "a string with at most 250 code points" })), "onlyAdminCanEdit": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether custom field is modifiable only by admin users." })), "placeholder": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a custom field placeholder value.<br/>If this field is not included in the payload,it will automatically be set to `null`." })), "required": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether custom field is mandatory or not." })), "status": Schema.optionalKey(Schema.Literals(["INACTIVE", "VISIBLE", "INVISIBLE"]).annotate({ "description": "Represents a custom field status.<br/>If this field is not included in the payload,it will automatically be set to default `INACTIVE`." })), "type": Schema.optionalKey(Schema.Literals(["TXT", "NUMBER", "DROPDOWN_SINGLE", "DROPDOWN_MULTIPLE", "CHECKBOX", "LINK"]).annotate({ "description": "Represents a custom field type. This field is now deprecated and it's value will be ignored by the server. It will be removed entirely in a future release. Please stop including it in your payloads. To change a custom field type, please create a new object with the desired type instead." })), "workspaceDefaultValue": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's default value in the workspace.<li>if type = NUMBER, then value must be a number</li><li>if type = DROPDOWN_MULTIPLE, value must be a list</li><li>if type = CHECKBOX, value must be true/false</li><li>otherwise any string</li>" })) }).annotate({ "identifier": "UpdateCustomFieldRequestV1" })

export type LogBinDocumentDto = { readonly "deletedAt"?: string, readonly "document"?: { readonly [x: string]: Schema.Json }, readonly "documentCode"?: string, readonly "id"?: string }

export const LogBinDocumentDto = Schema.Struct({ "deletedAt": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "document": Schema.optionalKey(Schema.Record(Schema.String, Schema.Json.annotate({ "expected": "JSON value" }))), "documentCode": Schema.optionalKey(Schema.String), "id": Schema.optionalKey(Schema.String) }).annotate({ "identifier": "LogBinDocumentDto" })

export type PageableCollectionLogBinDocumentDto = { readonly "response"?: globalThis.ReadonlyArray<LogBinDocumentDto> }

export const PageableCollectionLogBinDocumentDto = Schema.Struct({ "response": Schema.optionalKey(Schema.Array(LogBinDocumentDto)) }).annotate({ "identifier": "PageableCollectionLogBinDocumentDto" })

export type ExpenseDailyTotalsDtoV1 = { readonly "date"?: string, readonly "dateAsInstant"?: string, readonly "total"?: number }

export const ExpenseDailyTotalsDtoV1 = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format." })), "dateAsInstant": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense total.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }).annotate({ "description": "Represents a list of expense daily total data transfer objects.", "identifier": "ExpenseDailyTotalsDtoV1" })

export type ExpenseHydratedDtoV1 = { readonly "billable"?: boolean, readonly "category"?: ExpenseCategoryDto, readonly "date"?: string, readonly "fileId"?: string, readonly "fileName"?: string, readonly "id"?: string, readonly "isLocked"?: boolean, readonly "locked"?: boolean, readonly "notes"?: string, readonly "project"?: ProjectInfoDto, readonly "quantity"?: number, readonly "task"?: TaskInfoDto, readonly "total"?: number, readonly "userId"?: string, readonly "workspaceId"?: string }

export const ExpenseHydratedDtoV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "category": Schema.optionalKey(ExpenseCategoryDto), "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format." })), "fileId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file identifier across the system." })), "fileName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file name." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense identifier across the system." })), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "locked": Schema.optionalKey(Schema.Boolean), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." })), "project": Schema.optionalKey(ProjectInfoDto), "quantity": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense quantity as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "task": Schema.optionalKey(TaskInfoDto), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense total as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represent a list of hydrated expense objects.", "identifier": "ExpenseHydratedDtoV1" })

export type ExpensesWithCountDtoV1 = { readonly "count"?: number, readonly "expenses"?: globalThis.ReadonlyArray<ExpenseHydratedDtoV1> }

export const ExpensesWithCountDtoV1 = Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Represent result count.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "expenses": Schema.optionalKey(Schema.Array(ExpenseHydratedDtoV1).annotate({ "description": "Represent a list of hydrated expense objects." })) }).annotate({ "description": "Represents an expense with count data transfer object.", "identifier": "ExpensesWithCountDtoV1" })

export type ExpenseWeeklyTotalsDtoV1 = { readonly "date"?: string, readonly "total"?: number }

export const ExpenseWeeklyTotalsDtoV1 = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format." })), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense total.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }).annotate({ "description": "Represents a list of expense weekly total data transfer objects.", "identifier": "ExpenseWeeklyTotalsDtoV1" })

export type ExpensesAndTotalsDtoV1 = { readonly "dailyTotals"?: globalThis.ReadonlyArray<ExpenseDailyTotalsDtoV1>, readonly "expenses"?: ExpensesWithCountDtoV1, readonly "weeklyTotals"?: globalThis.ReadonlyArray<ExpenseWeeklyTotalsDtoV1> }

export const ExpensesAndTotalsDtoV1 = Schema.Struct({ "dailyTotals": Schema.optionalKey(Schema.Array(ExpenseDailyTotalsDtoV1).annotate({ "description": "Represents a list of expense daily total data transfer objects." })), "expenses": Schema.optionalKey(ExpensesWithCountDtoV1), "weeklyTotals": Schema.optionalKey(Schema.Array(ExpenseWeeklyTotalsDtoV1).annotate({ "description": "Represents a list of expense weekly total data transfer objects." })) }).annotate({ "identifier": "ExpensesAndTotalsDtoV1" })

export type CreateExpenseV1RequestMultipart = { readonly "amount": number, readonly "billable"?: boolean, readonly "categoryId": string, readonly "date": string, readonly "file": __ClientMultipartFile, readonly "notes"?: string, readonly "projectId": string, readonly "taskId"?: string, readonly "userId": string }

export const CreateExpenseV1RequestMultipart = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an expense amount as the double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isLessThanOrEqualTo(92233720368547760).annotate({ "expected": "a value less than or equal to 92233720368547760" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }), "date": Schema.String.annotate({ "description": "Provides a valid yyyy-MM-ddThh:mm:ssZ format date.", "format": "date-time" }), "file": __ClientMultipartFile, "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "CreateExpenseV1RequestMultipart" })

export type ExpenseDtoV1 = { readonly "billable"?: boolean, readonly "categoryId"?: string, readonly "date"?: string, readonly "fileId"?: string, readonly "id"?: string, readonly "isLocked"?: boolean, readonly "locked"?: boolean, readonly "notes"?: string, readonly "projectId"?: string, readonly "quantity"?: number, readonly "taskId"?: string, readonly "total"?: number, readonly "userId"?: string, readonly "workspaceId"?: string }

export const ExpenseDtoV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "categoryId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents category identifier across the system." })), "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format." })), "fileId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file identifier across the system." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense identifier across the system." })), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "locked": Schema.optionalKey(Schema.Boolean), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "quantity": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense quantity as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expense total as double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "ExpenseDtoV1" })

export type ExpenseCategoryDtoV1 = { readonly "archived"?: boolean, readonly "hasUnitPrice"?: boolean, readonly "id"?: string, readonly "name"?: string, readonly "priceInCents"?: number, readonly "unit"?: string, readonly "workspaceId"?: string }

export const ExpenseCategoryDtoV1 = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag that indicates whether the expense category is archived or not." })), "hasUnitPrice": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether expense category has unit price or none." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category name." })), "priceInCents": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents price in cents as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "unit": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense category unit." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents a list of expense categories data transfer object.", "identifier": "ExpenseCategoryDtoV1" })

export type ExpenseCategoriesWithCountDtoV1 = { readonly "categories"?: globalThis.ReadonlyArray<ExpenseCategoryDtoV1>, readonly "count"?: number }

export const ExpenseCategoriesWithCountDtoV1 = Schema.Struct({ "categories": Schema.optionalKey(Schema.Array(ExpenseCategoryDtoV1).annotate({ "description": "Represents a list of expense categories data transfer object." })), "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Indicates the number of expense categories returned.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "ExpenseCategoriesWithCountDtoV1" })

export type ExpenseCategoryV1Request = { readonly "hasUnitPrice"?: boolean, readonly "name": string, readonly "priceInCents"?: number, readonly "unit"?: string }

export const ExpenseCategoryV1Request = Schema.Struct({ "hasUnitPrice": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether expense category has unit price or none." })), "name": Schema.String.annotate({ "description": "Represents a valid expense category name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(250).annotate({ "expected": "a string with at most 250 code points" })), "priceInCents": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents price in cents as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "unit": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a valid expense category unit." })) }).annotate({ "identifier": "ExpenseCategoryV1Request" })

export type ExpenseCategoryArchiveV1Request = { readonly "archived"?: boolean }

export const ExpenseCategoryArchiveV1Request = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether to archive the expense category or not." })) }).annotate({ "identifier": "ExpenseCategoryArchiveV1Request" })

export type UpdateExpenseV1RequestMultipart = { readonly "amount": number, readonly "billable"?: boolean, readonly "categoryId": string, readonly "changeFields": globalThis.ReadonlyArray<"USER" | "DATE" | "PROJECT" | "TASK" | "CATEGORY" | "NOTES" | "AMOUNT" | "BILLABLE" | "FILE">, readonly "date": string, readonly "file": __ClientMultipartFile, readonly "notes"?: string, readonly "projectId"?: string, readonly "taskId"?: string, readonly "userId": string }

export const UpdateExpenseV1RequestMultipart = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an expense amount as the double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(92233720368547760).annotate({ "expected": "a value less than or equal to 92233720368547760" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }), "changeFields": Schema.Array(Schema.Literals(["USER", "DATE", "PROJECT", "TASK", "CATEGORY", "NOTES", "AMOUNT", "BILLABLE", "FILE"]).annotate({ "description": "Represents a list of expense change fields." })).annotate({ "description": "Represents a list of expense change fields." }), "date": Schema.String.annotate({ "description": "Provides a valid yyyy-MM-ddThh:mm:ssZ format date.", "format": "date-time" }), "file": __ClientMultipartFile, "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "UpdateExpenseV1RequestMultipart" })

export type DatePeriod = { readonly "endDate"?: string, readonly "startDate"?: string }

export const DatePeriod = Schema.Struct({ "endDate": Schema.optionalKey(Schema.String.annotate({ "format": "date" })), "startDate": Schema.optionalKey(Schema.String.annotate({ "format": "date" })) }).annotate({ "description": "Represents startDate and endDate of the holiday. Date is in format yyyy-mm-dd", "identifier": "DatePeriod" })

export type HolidayDtoV1 = { readonly "automaticTimeEntryCreation"?: boolean, readonly "datePeriod"?: DatePeriod, readonly "everyoneIncludingNew"?: boolean, readonly "id"?: string, readonly "name"?: string, readonly "occursAnnually"?: boolean, readonly "projectId"?: string, readonly "taskId"?: string, readonly "userGroupIds"?: globalThis.ReadonlyArray<string>, readonly "userIds"?: globalThis.ReadonlyArray<string>, readonly "workspaceId"?: string }

export const HolidayDtoV1 = Schema.Struct({ "automaticTimeEntryCreation": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates that time entries will be automatically created for this holiday." })), "datePeriod": Schema.optionalKey(DatePeriod), "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday is shown to new users." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents holiday identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the name of the holiday." })), "occursAnnually": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday occurs annually." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents projectId for automatic time entry creation." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents taskId for automatic time entry creation." })), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Indicates which user groups are included." })).annotate({ "description": "Indicates which user groups are included." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Indicates which users are included." })).annotate({ "description": "Indicates which users are included." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "HolidayDtoV1" })

export type DefaultEntitiesRequest = { readonly "projectId"?: string, readonly "taskId"?: string }

export const DefaultEntitiesRequest = Schema.Struct({ "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Default project for automatically created time entries" })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Default task for automatically created time entries" })) }).annotate({ "description": "Provides information about default project and task for automatically created time entries.", "identifier": "DefaultEntitiesRequest" })

export type AutomaticTimeEntryCreationRequest = { readonly "defaultEntities": DefaultEntitiesRequest, readonly "enabled"?: boolean }

export const AutomaticTimeEntryCreationRequest = Schema.Struct({ "defaultEntities": DefaultEntitiesRequest, "enabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates that automatic time entry creation is enabled." })) }).annotate({ "description": "Provides automatic time entry creation settings.", "identifier": "AutomaticTimeEntryCreationRequest" })

export type DatePeriodRequest = { readonly "endDate": string, readonly "startDate": string }

export const DatePeriodRequest = Schema.Struct({ "endDate": Schema.String.annotate({ "description": "yyyy-MM-dd format date" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "startDate": Schema.String.annotate({ "description": "yyyy-MM-dd format date" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "description": "Provide startDate and endDate for the holiday.", "identifier": "DatePeriodRequest" })

export type UserGroupIdsSchema = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ALL" | "ACTIVE" | "INACTIVE" }

export const UserGroupIdsSchema = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN"])), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents ids upon which filtering is performed." })).annotate({ "description": "Represents ids upon which filtering is performed." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ALL", "ACTIVE", "INACTIVE"]).annotate({ "description": "Represents user status." })) }).annotate({ "description": "Provide list with user group ids and corresponding status.", "identifier": "UserGroupIdsSchema" })

export type UserIdsSchema = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ALL" | "ACTIVE" | "INACTIVE" }

export const UserIdsSchema = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN"])), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents ids upon which filtering is performed." })).annotate({ "description": "Represents ids upon which filtering is performed." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ALL", "ACTIVE", "INACTIVE"]).annotate({ "description": "Represents user status." })) }).annotate({ "description": "Provide list with user ids and corresponding status.", "identifier": "UserIdsSchema" })

export type CreateHolidayRequestV1 = { readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationRequest, readonly "color"?: string, readonly "datePeriod": DatePeriodRequest, readonly "everyoneIncludingNew"?: boolean, readonly "name": string, readonly "occursAnnually"?: boolean, readonly "userGroups"?: UserGroupIdsSchema, readonly "users"?: UserIdsSchema }

export const CreateHolidayRequestV1 = Schema.Struct({ "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationRequest), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Provide color in format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "datePeriod": DatePeriodRequest, "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday is shown to new users." })), "name": Schema.String.annotate({ "description": "Provide the name of the holiday." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" })), "occursAnnually": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday occurs annually." })), "userGroups": Schema.optionalKey(UserGroupIdsSchema), "users": Schema.optionalKey(UserIdsSchema) }).annotate({ "identifier": "CreateHolidayRequestV1" })

export type ContainsUserGroupFilterRequest = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL" }

export const ContainsUserGroupFilterRequest = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Filters entities by status." })) }).annotate({ "description": "Provide list with user group ids and corresponding status.", "identifier": "ContainsUserGroupFilterRequest" })

export type ContainsUsersFilterRequestForHoliday = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ALL" | "ACTIVE" | "INACTIVE", readonly "statuses"?: globalThis.ReadonlyArray<string> }

export const ContainsUsersFilterRequestForHoliday = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ALL", "ACTIVE", "INACTIVE"]).annotate({ "description": "Filters entities by status." })), "statuses": Schema.optionalKey(Schema.Array(Schema.String)) }).annotate({ "description": "Provide list with users ids and corresponding status.", "identifier": "ContainsUsersFilterRequestForHoliday" })

export type UpdateHolidayRequestV1 = { readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationRequest, readonly "color"?: string, readonly "datePeriod": DatePeriodRequest, readonly "everyoneIncludingNew"?: boolean, readonly "name": string, readonly "occursAnnually": boolean, readonly "userGroups"?: ContainsUserGroupFilterRequest, readonly "users"?: ContainsUsersFilterRequestForHoliday }

export const UpdateHolidayRequestV1 = Schema.Struct({ "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationRequest), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Provide color in format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "datePeriod": DatePeriodRequest, "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday is shown to new users." })), "name": Schema.String.annotate({ "description": "Provide the name you would like to use for updating the holiday." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "occursAnnually": Schema.Boolean.annotate({ "description": "Indicates whether the holiday occurs annually." }), "userGroups": Schema.optionalKey(ContainsUserGroupFilterRequest), "users": Schema.optionalKey(ContainsUsersFilterRequestForHoliday) }).annotate({ "identifier": "UpdateHolidayRequestV1" })

export type AutoImportHolidaySettingDto = { readonly "day"?: number, readonly "enabled"?: boolean, readonly "month"?: number }

export const AutoImportHolidaySettingDto = Schema.Struct({ "day": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "enabled": Schema.optionalKey(Schema.Boolean), "month": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "description": "Represents holiday auto import settings.", "identifier": "AutoImportHolidaySettingDto" })

export type DefaultEntitiesDto = { readonly "projectId"?: string, readonly "taskId"?: string }

export const DefaultEntitiesDto = Schema.Struct({ "projectId": Schema.optionalKey(Schema.String), "taskId": Schema.optionalKey(Schema.String) }).annotate({ "identifier": "DefaultEntitiesDto" })

export type AutomaticTimeEntryCreationDto = { readonly "defaultEntities"?: DefaultEntitiesDto, readonly "enabled"?: boolean }

export const AutomaticTimeEntryCreationDto = Schema.Struct({ "defaultEntities": Schema.optionalKey(DefaultEntitiesDto), "enabled": Schema.optionalKey(Schema.Boolean) }).annotate({ "description": "Represents automatic time entry creation settings.", "identifier": "AutomaticTimeEntryCreationDto" })

export type EntityIdNameDto = { readonly "id"?: string, readonly "name"?: string }

export const EntityIdNameDto = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String) }).annotate({ "description": "Contains names of users that are assigned to holiday.", "identifier": "EntityIdNameDto" })

export type HolidayDto = { readonly "autoImportHolidaySettingDto"?: AutoImportHolidaySettingDto, readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationDto, readonly "color"?: string, readonly "countryName"?: string, readonly "datePeriod"?: DatePeriod, readonly "everyoneIncludingNew"?: boolean, readonly "id"?: string, readonly "imported"?: boolean, readonly "name"?: string, readonly "occursAnnually"?: boolean, readonly "userGroupIds"?: globalThis.ReadonlyArray<string>, readonly "userGroups"?: globalThis.ReadonlyArray<EntityIdNameDto>, readonly "userIds"?: globalThis.ReadonlyArray<string>, readonly "users"?: globalThis.ReadonlyArray<EntityIdNameDto>, readonly "workspaceId"?: string }

export const HolidayDto = Schema.Struct({ "autoImportHolidaySettingDto": Schema.optionalKey(AutoImportHolidaySettingDto), "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationDto), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Provide color in format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." })), "countryName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents imported public holiday country name." })), "datePeriod": Schema.optionalKey(DatePeriod), "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday is shown to new users." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents holiday identifier across the system." })), "imported": Schema.optionalKey(Schema.Boolean), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the name of the holiday." })), "occursAnnually": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the holiday occurs annually." })), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Indicates which user groups are included." })).annotate({ "description": "Indicates which user groups are included." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "userGroups": Schema.optionalKey(Schema.Array(EntityIdNameDto).annotate({ "description": "Contains names of user groups that are assigned to holiday." })), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Indicates which users are included." })).annotate({ "description": "Indicates which users are included." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "users": Schema.optionalKey(Schema.Array(EntityIdNameDto).annotate({ "description": "Contains names of users that are assigned to holiday." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "HolidayDto" })

export type RateWithCurrencyRequestV1 = { readonly "amount": number, readonly "currency": string, readonly "includeApproved"?: boolean, readonly "since"?: string }

export const RateWithCurrencyRequestV1 = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "currency": Schema.String.annotate({ "description": "Represents a currency." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" })), "includeApproved": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents if approved time entries' rates should be updated." })), "since": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date and time in yyyy-MM-ddThh:mm:ssZ format." })) }).annotate({ "identifier": "RateWithCurrencyRequestV1" })

export type InvoiceDtoV1 = { readonly "amount"?: number, readonly "balance"?: number, readonly "clientId"?: string, readonly "clientName"?: string, readonly "currency"?: string, readonly "dueDate"?: string, readonly "id"?: string, readonly "issuedDate"?: string, readonly "number"?: string, readonly "paid"?: number, readonly "status"?: "UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE" }

export const InvoiceDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "balance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name for an invoice." })), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the currency used by the invoice." })), "dueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice identifier across the system." })), "issuedDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "number": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice number." })), "paid": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice paid amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "status": Schema.optionalKey(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"]).annotate({ "description": "Represents the status of an invoice." })) }).annotate({ "description": "Represents a list of invoices.", "identifier": "InvoiceDtoV1" })

export type InvoicesListDtoV1 = { readonly "invoices"?: globalThis.ReadonlyArray<InvoiceDtoV1>, readonly "total"?: number }

export const InvoicesListDtoV1 = Schema.Struct({ "invoices": Schema.optionalKey(Schema.Array(InvoiceDtoV1).annotate({ "description": "Represents a list of invoices." })), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the total invoice count.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "InvoicesListDtoV1" })

export type CreateInvoiceRequest = { readonly "clientId": string, readonly "currency": string, readonly "dueDate": string, readonly "issuedDate": string, readonly "number": string, readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const CreateInvoiceRequest = Schema.Struct({ "clientId": Schema.String.annotate({ "description": "Represents a client identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "currency": Schema.String.annotate({ "description": "Represents the currency used by the invoice." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dueDate": Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "issuedDate": Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "number": Schema.String.annotate({ "description": "Represents an invoice number." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"])) }).annotate({ "identifier": "CreateInvoiceRequest" })

export type CreateInvoiceDtoV1 = { readonly "billFrom"?: string, readonly "clientId"?: string, readonly "currency"?: string, readonly "dueDate"?: string, readonly "id"?: string, readonly "issuedDate"?: string, readonly "number"?: string }

export const CreateInvoiceDtoV1 = Schema.Struct({ "billFrom": Schema.optionalKey(Schema.String.annotate({ "description": "Represents to whom the invoice should be billed from." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the currency used by the invoice." })), "dueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice identifier across the system." })), "issuedDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "number": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice number." })) }).annotate({ "identifier": "CreateInvoiceDtoV1" })

export type ContainsArchivedFilterRequest = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ACTIVE" | "ARCHIVED" | "ALL" }

export const ContainsArchivedFilterRequest = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"]).annotate({ "description": "Filters entities by status." })) }).annotate({ "description": "Represents a project filter for imported items.", "identifier": "ContainsArchivedFilterRequest" })

export type BaseFilterRequest = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string> }

export const BaseFilterRequest = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents a company filter object. If provided, you'll get a filtered list of invoices that matches the specified company filter.", "identifier": "BaseFilterRequest" })

export type TimeRangeRequestDtoV1 = { readonly "issue-date-end"?: string, readonly "issue-date-start"?: string }

export const TimeRangeRequestDtoV1 = Schema.Struct({ "issue-date-end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format. This is the lower bound of the time range." })), "issue-date-start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-dd format. This is the lower bound of the time range." })) }).annotate({ "description": "Represents a time range object. If provided, you'll get a filtered list of invoices that has issue date within the time range specified.", "identifier": "TimeRangeRequestDtoV1" })

export type InvoiceFilterRequestV1 = { readonly "clients"?: ContainsArchivedFilterRequest, readonly "companies"?: BaseFilterRequest, readonly "exactAmount"?: number, readonly "exactBalance"?: number, readonly "greaterThanAmount"?: number, readonly "greaterThanBalance"?: number, readonly "invoiceNumber"?: string, readonly "issueDate"?: TimeRangeRequestDtoV1, readonly "lessThanAmount"?: number, readonly "lessThanBalance"?: number, readonly "page"?: number, readonly "pageSize"?: number, readonly "sortColumn"?: "ID" | "CLIENT" | "DUE_ON" | "ISSUE_DATE" | "AMOUNT" | "BALANCE", readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "statuses"?: globalThis.ReadonlyArray<"UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE">, readonly "strictSearch"?: boolean }

export const InvoiceFilterRequestV1 = Schema.Struct({ "clients": Schema.optionalKey(ContainsArchivedFilterRequest), "companies": Schema.optionalKey(BaseFilterRequest), "exactAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount. If provided, you'll get a filtered list of invoices that has the equal amount as specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "exactBalance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance. If provided, you'll get a filtered list of invoices that has the equal balance as specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "greaterThanAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount. If provided, you'll get a filtered list of invoices that has amount greater than specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "greaterThanBalance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance. If provided, you'll get a filtered list of invoices that has balance greater than specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "invoiceNumber": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of invoices that contain the provided string in their invoice number." })), "issueDate": Schema.optionalKey(TimeRangeRequestDtoV1), "lessThanAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount. If provided, you'll get a filtered list of invoices that has amount less than specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "lessThanBalance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance. If provided, you'll get a filtered list of invoices that has balance less than specified.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "sortColumn": Schema.optionalKey(Schema.Literals(["ID", "CLIENT", "DUE_ON", "ISSUE_DATE", "AMOUNT", "BALANCE"]).annotate({ "description": "Represents the column name to be used as sorting criteria." })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "Represents the sorting order." })), "statuses": Schema.optionalKey(Schema.Array(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"]).annotate({ "description": "Represents a list of invoice statuses. If provided, you'll get a filtered list of invoices that matches any of the invoice status provided." })).annotate({ "description": "Represents a list of invoice statuses. If provided, you'll get a filtered list of invoices that matches any of the invoice status provided." })), "strictSearch": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to toggle on/off strict search mode. When set to true, search by invoice number only will return invoices whose number exactly matches the string value given for the 'invoiceNumber' parameter. When set to false, results will also include invoices whose number contain the string value, but could be longer than the string value itself. For example, if there is an invoice with the number '123456', and the search value is '123', setting strict-name-search to true will not return that invoice in the results, whereas setting it to false will." })) }).annotate({ "identifier": "InvoiceFilterRequestV1" })

export type VisibleZeroFieldsInvoice = never

export const VisibleZeroFieldsInvoice = Schema.Never.annotate({ "identifier": "VisibleZeroFieldsInvoice" })

export type InvoiceInfoV1 = { readonly "amount"?: number, readonly "balance"?: number, readonly "billFrom"?: string, readonly "clientId"?: string, readonly "clientName"?: string, readonly "currency"?: string, readonly "daysOverdue"?: number, readonly "dueDate"?: string, readonly "id"?: string, readonly "issuedDate"?: string, readonly "number"?: string, readonly "paid"?: number, readonly "status"?: "UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE", readonly "visibleZeroFields"?: VisibleZeroFieldsInvoice }

export const InvoiceInfoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "balance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "billFrom": Schema.optionalKey(Schema.String.annotate({ "description": "Represents to whom an invoice is billed from." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name for an invoice." })), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the currency used by the invoice." })), "daysOverdue": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the number of days an invoice is overdue.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "dueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice identifier across the system." })), "issuedDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "number": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice number." })), "paid": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice paid amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "status": Schema.optionalKey(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"]).annotate({ "description": "Represents the status of an invoice." })), "visibleZeroFields": Schema.optionalKey(VisibleZeroFieldsInvoice) }).annotate({ "description": "Represents a list of invoice info.", "identifier": "InvoiceInfoV1" })

export type InvoiceInfoResponseDtoV1 = { readonly "invoices"?: globalThis.ReadonlyArray<InvoiceInfoV1>, readonly "total"?: number }

export const InvoiceInfoResponseDtoV1 = Schema.Struct({ "invoices": Schema.optionalKey(Schema.Array(InvoiceInfoV1).annotate({ "description": "Represents a list of invoice info." })), "total": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the total invoice count.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "InvoiceInfoResponseDtoV1" })

export type InvoiceDefaultSettingsDto = { readonly "companyId"?: string, readonly "defaultImportExpenseItemTypeId"?: string, readonly "defaultImportTimeItemTypeId"?: string, readonly "dueDays"?: number, readonly "itemType"?: string, readonly "itemTypeId"?: string, readonly "notes"?: string, readonly "subject"?: string, readonly "tax"?: number, readonly "tax2"?: number, readonly "tax2Percent"?: number, readonly "taxPercent"?: number, readonly "taxType"?: "COMPOUND" | "SIMPLE" | "NONE" }

export const InvoiceDefaultSettingsDto = Schema.Struct({ "companyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents company identifier across the system." })), "defaultImportExpenseItemTypeId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents item type identifier across the system." })), "defaultImportTimeItemTypeId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents item type identifier across the system." })), "dueDays": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice number of due days.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "itemType": Schema.optionalKey(Schema.String.annotate({ "writeOnly": true })), "itemTypeId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents item type identifier across the system." })), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice note." })), "subject": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice subject." })), "tax": Schema.optionalKey(Schema.Number.annotate({ "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "tax2": Schema.optionalKey(Schema.Number.annotate({ "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "tax2Percent": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a tax amount in percentage.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "taxPercent": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a tax amount in percentage.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "taxType": Schema.optionalKey(Schema.Literals(["COMPOUND", "SIMPLE", "NONE"]).annotate({ "description": "Represents a tax type." })) }).annotate({ "description": "Represents an invoice default settings object.", "identifier": "InvoiceDefaultSettingsDto" })

export type InvoiceExportFields = { readonly "RTL"?: boolean, readonly "itemType"?: boolean, readonly "quantity"?: boolean, readonly "rtl"?: boolean, readonly "tax"?: boolean, readonly "tax2"?: boolean, readonly "unitPrice"?: boolean }

export const InvoiceExportFields = Schema.Struct({ "RTL": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "itemType": Schema.optionalKey(Schema.Boolean), "quantity": Schema.optionalKey(Schema.Boolean), "rtl": Schema.optionalKey(Schema.Boolean), "tax": Schema.optionalKey(Schema.Boolean), "tax2": Schema.optionalKey(Schema.Boolean), "unitPrice": Schema.optionalKey(Schema.Boolean) }).annotate({ "description": "Represents an invoice export fields object.", "identifier": "InvoiceExportFields" })

export type LabelsCustomization = { readonly "amount"?: string, readonly "billFrom"?: string, readonly "billTo"?: string, readonly "description"?: string, readonly "discount"?: string, readonly "dueDate"?: string, readonly "issueDate"?: string, readonly "itemType"?: string, readonly "notes"?: string, readonly "paid"?: string, readonly "quantity"?: string, readonly "subtotal"?: string, readonly "tax"?: string, readonly "tax2"?: string, readonly "total"?: string, readonly "totalAmount"?: string, readonly "unitPrice"?: string }

export const LabelsCustomization = Schema.Struct({ "amount": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice amount." })), "billFrom": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a string an invoice is billed from." })), "billTo": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a string an invoice is billed to." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a description of an invoice." })), "discount": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice discount amount." })), "dueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a due date in yyyy-MM-dd format." })), "issueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an issue date in yyyy-MM-dd format." })), "itemType": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an item type." })), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an invoice." })), "paid": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice paid amount." })), "quantity": Schema.optionalKey(Schema.String.annotate({ "description": "Represents quantity." })), "subtotal": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice subtotal." })), "tax": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice tax amount." })), "tax2": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice tax amount." })), "total": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice total amount." })), "totalAmount": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice total amount." })), "unitPrice": Schema.optionalKey(Schema.String.annotate({ "description": "Represents unit price." })) }).annotate({ "description": "Represents a label customization object.", "identifier": "LabelsCustomization" })

export type InvoiceSettingsDtoV1 = { readonly "defaults"?: InvoiceDefaultSettingsDto, readonly "exportFields"?: InvoiceExportFields, readonly "labels"?: LabelsCustomization }

export const InvoiceSettingsDtoV1 = Schema.Struct({ "defaults": Schema.optionalKey(InvoiceDefaultSettingsDto), "exportFields": Schema.optionalKey(InvoiceExportFields), "labels": Schema.optionalKey(LabelsCustomization) }).annotate({ "identifier": "InvoiceSettingsDtoV1" })

export type InvoiceDefaultSettingsRequestV1 = { readonly "companyId"?: string, readonly "dueDays"?: number, readonly "itemTypeId"?: string, readonly "notes": string, readonly "subject": string, readonly "tax2Percent"?: number, readonly "taxPercent"?: number, readonly "taxType"?: "COMPOUND" | "SIMPLE" | "NONE" }

export const InvoiceDefaultSettingsRequestV1 = Schema.Struct({ "companyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents company identifier across the system." })), "dueDays": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice number of due days.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "itemTypeId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents item type identifier across the system." })), "notes": Schema.String.annotate({ "description": "Represents an invoice note." }), "subject": Schema.String.annotate({ "description": "Represents an invoice subject." }), "tax2Percent": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a tax amount in percentage.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "taxPercent": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a tax amount in percentage.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "taxType": Schema.optionalKey(Schema.Literals(["COMPOUND", "SIMPLE", "NONE"]).annotate({ "description": "Represents a tax type." })) }).annotate({ "description": "Represents an invoice default settings object.", "identifier": "InvoiceDefaultSettingsRequestV1" })

export type InvoiceExportFieldsRequest = { readonly "itemType"?: boolean, readonly "quantity"?: boolean, readonly "rtl"?: boolean, readonly "tax"?: boolean, readonly "tax2"?: boolean, readonly "unitPrice"?: boolean }

export const InvoiceExportFieldsRequest = Schema.Struct({ "itemType": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export item type." })), "quantity": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export quantity." })), "rtl": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export RTL." })), "tax": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export tax." })), "tax2": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export tax2." })), "unitPrice": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to export unit price." })) }).annotate({ "description": "Represents an invoice export fields object.", "identifier": "InvoiceExportFieldsRequest" })

export type LabelsCustomizationRequest = { readonly "amount": string, readonly "billFrom": string, readonly "billTo": string, readonly "description": string, readonly "discount": string, readonly "dueDate": string, readonly "issueDate": string, readonly "itemType": string, readonly "notes": string, readonly "paid": string, readonly "quantity": string, readonly "subtotal": string, readonly "tax": string, readonly "tax2": string, readonly "total": string, readonly "totalAmountDue": string, readonly "unitPrice": string }

export const LabelsCustomizationRequest = Schema.Struct({ "amount": Schema.String.annotate({ "description": "Represents invoice amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "billFrom": Schema.String.annotate({ "description": "Represents invoice bill from label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "billTo": Schema.String.annotate({ "description": "Represents invoice bill to label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "description": Schema.String.annotate({ "description": "Represents invoice description label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "discount": Schema.String.annotate({ "description": "Represents invoice discount amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "dueDate": Schema.String.annotate({ "description": "Represents invoice due date label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "issueDate": Schema.String.annotate({ "description": "Represents invoice issue date label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "itemType": Schema.String.annotate({ "description": "Represents invoice item type label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "notes": Schema.String.annotate({ "description": "Represents invoice notes label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "paid": Schema.String.annotate({ "description": "Represents invoice paid amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "quantity": Schema.String.annotate({ "description": "Represents invoice quantity label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "subtotal": Schema.String.annotate({ "description": "Represents invoice subtotal label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "tax": Schema.String.annotate({ "description": "Represents invoice tax amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "tax2": Schema.String.annotate({ "description": "Represents invoice tax 2 amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "total": Schema.String.annotate({ "description": "Represents invoice total amount label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "totalAmountDue": Schema.String.annotate({ "description": "Represents invoice total amount due label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })), "unitPrice": Schema.String.annotate({ "description": "Represents invoice unit price label." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(20).annotate({ "expected": "a string with at most 20 code points" })) }).annotate({ "description": "Represents a label customization object.", "identifier": "LabelsCustomizationRequest" })

export type UpdateInvoiceSettingsRequestV1 = { readonly "defaults"?: InvoiceDefaultSettingsRequestV1, readonly "exportFields"?: InvoiceExportFieldsRequest, readonly "labels": LabelsCustomizationRequest }

export const UpdateInvoiceSettingsRequestV1 = Schema.Struct({ "defaults": Schema.optionalKey(InvoiceDefaultSettingsRequestV1), "exportFields": Schema.optionalKey(InvoiceExportFieldsRequest), "labels": LabelsCustomizationRequest }).annotate({ "identifier": "UpdateInvoiceSettingsRequestV1" })

export type CalculationType = never

export const CalculationType = Schema.Never.annotate({ "identifier": "CalculationType" })

export type ApplyTaxes = never

export const ApplyTaxes = Schema.Never.annotate({ "identifier": "ApplyTaxes" })

export type InvoiceItemDto = { readonly "amount"?: number, readonly "applyTaxes"?: ApplyTaxes, readonly "description"?: string, readonly "expenseIds"?: globalThis.ReadonlyArray<string>, readonly "importType"?: "NOT_IMPORTED" | "TIME_ENTRY_IMPORT" | "EXPENSE_IMPORT", readonly "itemType"?: string, readonly "order"?: number, readonly "quantity"?: number, readonly "timeEntryIds"?: globalThis.ReadonlyArray<string>, readonly "unitPrice"?: number }

export const InvoiceItemDto = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents item amount.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "applyTaxes": Schema.optionalKey(ApplyTaxes), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice item description." })), "expenseIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of imported expense ids." })).annotate({ "description": "Represents a list of imported expense ids." })), "importType": Schema.optionalKey(Schema.Literals(["NOT_IMPORTED", "TIME_ENTRY_IMPORT", "EXPENSE_IMPORT"]).annotate({ "description": "Represents the invoice item import type." })), "itemType": Schema.optionalKey(Schema.String.annotate({ "description": "Represents item type." })), "order": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "quantity": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents item quantity.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "timeEntryIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of imported time entry ids." })).annotate({ "description": "Represents a list of imported time entry ids." })), "unitPrice": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents item unit price.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "description": "Represents a list of invoice item datatransfer objects.", "identifier": "InvoiceItemDto" })

export type TaxType = never

export const TaxType = Schema.Never.annotate({ "identifier": "TaxType" })

export type InvoiceOverviewDtoV1 = { readonly "amount"?: number, readonly "balance"?: number, readonly "billFrom"?: string, readonly "calculationType"?: CalculationType, readonly "clientAddress"?: string, readonly "clientId"?: string, readonly "clientName"?: string, readonly "companyId"?: string, readonly "containsImportedExpenses"?: boolean, readonly "containsImportedTimes"?: boolean, readonly "currency"?: string, readonly "discount"?: number, readonly "discountAmount"?: number, readonly "dueDate"?: string, readonly "id"?: string, readonly "issuedDate"?: string, readonly "items"?: globalThis.ReadonlyArray<InvoiceItemDto>, readonly "note"?: string, readonly "number"?: string, readonly "paid"?: number, readonly "status"?: "UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE", readonly "subject"?: string, readonly "subtotal"?: number, readonly "tax"?: number, readonly "tax2"?: number, readonly "tax2Amount"?: number, readonly "taxAmount"?: number, readonly "taxType"?: TaxType, readonly "userId"?: string, readonly "visibleZeroFields"?: VisibleZeroFieldsInvoice }

export const InvoiceOverviewDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "balance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice balance amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "billFrom": Schema.optionalKey(Schema.String.annotate({ "description": "Represents to whom the invoice should be billed from." })), "calculationType": Schema.optionalKey(CalculationType), "clientAddress": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client address." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name for an invoice." })), "companyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents company identifier across the system." })), "containsImportedExpenses": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether invoice contains imported expenses." })), "containsImportedTimes": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether invoice contains imported items." })), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the currency used by the invoice." })), "discount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice discount amount as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "discountAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice discount amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "dueDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice identifier across the system." })), "issuedDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "items": Schema.optionalKey(Schema.Array(InvoiceItemDto).annotate({ "description": "Represents a list of invoice item datatransfer objects." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice note." })), "number": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice number." })), "paid": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice paid amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "status": Schema.optionalKey(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"]).annotate({ "description": "Represents the status of an invoice." })), "subject": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice subject." })), "subtotal": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice subtotal as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "tax": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice tax amount as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "tax2": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice tax amount as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "tax2Amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice tax amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "taxAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice tax amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "taxType": Schema.optionalKey(TaxType), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "visibleZeroFields": Schema.optionalKey(VisibleZeroFieldsInvoice) }).annotate({ "identifier": "InvoiceOverviewDtoV1" })

export type UpdateInvoiceRequestV1 = { readonly "clientId"?: string, readonly "companyId"?: string, readonly "currency": string, readonly "discountPercent": number, readonly "dueDate": string, readonly "issuedDate": string, readonly "note"?: string, readonly "number": string, readonly "subject"?: string, readonly "tax2Percent": number, readonly "taxPercent": number, readonly "taxType"?: TaxType, readonly "visibleZeroFields"?: "TAX" | "TAX_2" | "DISCOUNT" }

export const UpdateInvoiceRequestV1 = Schema.Struct({ "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "companyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents company identifier across the system." })), "currency": Schema.String.annotate({ "description": "Represents the currency used by the invoice." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" })), "discountPercent": Schema.Number.annotate({ "description": "Represents an invoice discount percent as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })), "dueDate": Schema.String.annotate({ "description": "Represents an invoice due date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "issuedDate": Schema.String.annotate({ "description": "Represents an invoice issued date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice note." })), "number": Schema.String.annotate({ "description": "Represents an invoice number." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "subject": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice subject." })), "tax2Percent": Schema.Number.annotate({ "description": "Represents an invoice tax 2 percent as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })), "taxPercent": Schema.Number.annotate({ "description": "Represents an invoice tax percent as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })), "taxType": Schema.optionalKey(TaxType), "visibleZeroFields": Schema.optionalKey(Schema.Literals(["TAX", "TAX_2", "DISCOUNT"]).annotate({ "description": "Represents a list of zero value invoice fields that will be visible." })) }).annotate({ "identifier": "UpdateInvoiceRequestV1" })

export type CreateInvoiceItemRequestV1 = { readonly "applyTaxes": "TAX1" | "TAX2" | "TAX1TAX2" | "NONE", readonly "description": string, readonly "itemType": string, readonly "quantity": number, readonly "unitPrice": number }

export const CreateInvoiceItemRequestV1 = Schema.Struct({ "applyTaxes": Schema.Literals(["TAX1", "TAX2", "TAX1TAX2", "NONE"]).annotate({ "description": "Represents taxes applied to the invoice item. Applies only when the specified taxes are active on the invoice." }), "description": Schema.String.annotate({ "description": "Represents an invoice item description." }), "itemType": Schema.String.annotate({ "description": "Represents an item type.`Service` will be default" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "quantity": Schema.Number.annotate({ "description": "Represents an item quantity.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })), "unitPrice": Schema.Number.annotate({ "description": "Represents an item unit price.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })) }).annotate({ "identifier": "CreateInvoiceItemRequestV1" })

export type ImportTimeEntriesAndExpensesRequestV1 = { readonly "expenseFieldsForDetailedGroup"?: globalThis.ReadonlyArray<"PROJECT" | "TASK" | "CATEGORY" | "NOTE" | "DATE" | "USER">, readonly "expensesGroupBy"?: "CATEGORY" | "PROJECT" | "USER", readonly "expensesGroupType"?: "GROUPED" | "DETAILED", readonly "from": string, readonly "importExpenses": boolean, readonly "projectFilter": ContainsArchivedFilterRequest, readonly "roundTimeEntryDuration"?: boolean, readonly "timeEntryFieldsForDetailedGroup"?: globalThis.ReadonlyArray<"PROJECT" | "TASK" | "TAGS" | "DESCRIPTION" | "DATE" | "USER">, readonly "timeEntryGroupType": "SINGLE_ITEM" | "GROUPED" | "DETAILED", readonly "timeEntryPrimaryGroupBy"?: "USER" | "PROJECT" | "DATE", readonly "timeEntrySecondaryGroupBy"?: "PROJECT" | "USER" | "TASK" | "DATE" | "DESCRIPTION" | "NONE", readonly "to": string }

export const ImportTimeEntriesAndExpensesRequestV1 = Schema.Struct({ "expenseFieldsForDetailedGroup": Schema.optionalKey(Schema.Array(Schema.Literals(["PROJECT", "TASK", "CATEGORY", "NOTE", "DATE", "USER"]).annotate({ "description": "Represents a set of expense fields to include when using the DETAILED expense grouping type." })).annotate({ "description": "Represents a set of expense fields to include when using the DETAILED expense grouping type." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "expensesGroupBy": Schema.optionalKey(Schema.Literals(["CATEGORY", "PROJECT", "USER"]).annotate({ "description": "Represents a group field when using the GROUPED expense group type." })), "expensesGroupType": Schema.optionalKey(Schema.Literals(["GROUPED", "DETAILED"]).annotate({ "description": "Represents an expense group type." })), "from": Schema.String.annotate({ "description": "Represents date and time in the yyyy-MM-ddThh:mm:ssZ format." }), "importExpenses": Schema.Boolean.annotate({ "description": "Indicates if billable expenses should be imported alongside time entries." }), "projectFilter": ContainsArchivedFilterRequest, "roundTimeEntryDuration": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates if imported time entry durations should be rounded to the nearest 15 minute interval." })), "timeEntryFieldsForDetailedGroup": Schema.optionalKey(Schema.Array(Schema.Literals(["PROJECT", "TASK", "TAGS", "DESCRIPTION", "DATE", "USER"]).annotate({ "description": "Represents a set of time entry fields to include when using DETAILED time entry grouping type." })).annotate({ "description": "Represents a set of time entry fields to include when using DETAILED time entry grouping type." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "timeEntryGroupType": Schema.Literals(["SINGLE_ITEM", "GROUPED", "DETAILED"]).annotate({ "description": "Represents a time entry group type." }), "timeEntryPrimaryGroupBy": Schema.optionalKey(Schema.Literals(["USER", "PROJECT", "DATE"]).annotate({ "description": "Represents a primary group field when using the GROUPED time entry grouping type." })), "timeEntrySecondaryGroupBy": Schema.optionalKey(Schema.Literals(["PROJECT", "USER", "TASK", "DATE", "DESCRIPTION", "NONE"]).annotate({ "description": "Represents a secondary group field when using the GROUPED time entry grouping type. Should not have the same grouping type as the primary group field." })), "to": Schema.String.annotate({ "description": "Represents date and time in the yyyy-MM-ddThh:mm:ssZ format." }) }).annotate({ "identifier": "ImportTimeEntriesAndExpensesRequestV1" })

export type InvoicePaymentDtoV1 = { readonly "amount"?: number, readonly "author"?: string, readonly "date"?: string, readonly "id"?: string, readonly "note"?: string }

export const InvoicePaymentDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice payment amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "author": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice payment author." })), "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice payment date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents invoice payment identifier across the system." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice payment note." })) }).annotate({ "identifier": "InvoicePaymentDtoV1" })

export type CreateInvoicePaymentRequest = { readonly "amount"?: number, readonly "note"?: string, readonly "paymentDate"?: string }

export const CreateInvoicePaymentRequest = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an invoice payment amount as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice payment note." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(1000).annotate({ "expected": "a string with at most 1000 code points" }))), "paymentDate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an invoice payment date in yyyy-MM-ddThh:mm:ssZ format." })) }).annotate({ "identifier": "CreateInvoicePaymentRequest" })

export type ChangeInvoiceStatusRequestV1 = { readonly "invoiceStatus"?: "UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE" }

export const ChangeInvoiceStatusRequestV1 = Schema.Struct({ "invoiceStatus": Schema.optionalKey(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"]).annotate({ "description": "Represents the invoice status to be set." })) }).annotate({ "identifier": "ChangeInvoiceStatusRequestV1" })

export type UpsertUserCustomFieldRequest = { readonly "customFieldId": string, readonly "value"?: Schema.Json }

export const UpsertUserCustomFieldRequest = Schema.Struct({ "customFieldId": Schema.String.annotate({ "description": "Represents custom field identifier across the system." }), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents custom field value." })) }).annotate({ "description": "Represents a list of upsert user custom field request.", "identifier": "UpsertUserCustomFieldRequest" })

export type LimitedUserRequest = { readonly "costRate"?: number, readonly "hourlyRate"?: number, readonly "name": string, readonly "userCustomFields"?: globalThis.ReadonlyArray<UpsertUserCustomFieldRequest>, readonly "userGroups"?: globalThis.ReadonlyArray<string>, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "workCapacity"?: string, readonly "workingDays"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY" }

export const LimitedUserRequest = Schema.Struct({ "costRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents cost rate of user. Example: 12300 for 123", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "hourlyRate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents hourly rate of user. Example: 12300 for 123", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "name": Schema.String.annotate({ "description": "Represents name of the user." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "userCustomFields": Schema.optionalKey(Schema.Array(UpsertUserCustomFieldRequest).annotate({ "description": "Represents a list of upsert user custom field request." })), "userGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents the user group names of the user" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" }))).annotate({ "description": "Represents the user group names of the user" }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "workCapacity": Schema.optionalKey(Schema.String.annotate({ "description": "Represents work capacity as a time duration in the ISO-8601 format." })), "workingDays": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a list of days of the week." })) }).annotate({ "identifier": "LimitedUserRequest" })

export type AddLimitedUsersRequest = { readonly "users": globalThis.ReadonlyArray<LimitedUserRequest> }

export const AddLimitedUsersRequest = Schema.Struct({ "users": Schema.Array(LimitedUserRequest).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxLength(250).annotate({ "expected": "a value with a length of at most 250" })) }).annotate({ "identifier": "AddLimitedUsersRequest" })

export type UserCustomFieldValueFullDtoV1 = { readonly "customField"?: CustomFieldDtoV1, readonly "customFieldId"?: string, readonly "name"?: string, readonly "sourceType"?: "WORKSPACE" | "USER", readonly "type"?: "TXT" | "NUMBER" | "DROPDOWN_SINGLE" | "DROPDOWN_MULTIPLE" | "CHECKBOX" | "LINK", readonly "userId"?: string, readonly "value"?: Schema.Json }

export const UserCustomFieldValueFullDtoV1 = Schema.Struct({ "customField": Schema.optionalKey(CustomFieldDtoV1), "customFieldId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user custom field name." })), "sourceType": Schema.optionalKey(Schema.Literals(["WORKSPACE", "USER"]).annotate({ "description": "Represents user custom field source type." })), "type": Schema.optionalKey(Schema.Literals(["TXT", "NUMBER", "DROPDOWN_SINGLE", "DROPDOWN_MULTIPLE", "CHECKBOX", "LINK"]).annotate({ "description": "Represents custom field type." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents user custom field value." })) }).annotate({ "description": "Represents a list of value objects for user’s custom fields.", "identifier": "UserCustomFieldValueFullDtoV1" })

export type MemberProfileDtoV1 = { readonly "email"?: string, readonly "hasPassword"?: boolean, readonly "hasPendingApprovalRequest"?: boolean, readonly "imageUrl"?: string, readonly "name"?: string, readonly "userCustomFieldValues"?: globalThis.ReadonlyArray<UserCustomFieldValueFullDtoV1>, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "workCapacity"?: string, readonly "workingDays"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "workspaceNumber"?: number }

export const MemberProfileDtoV1 = Schema.Struct({ "email": Schema.optionalKey(Schema.String.annotate({ "description": "Represents email address of the user." })), "hasPassword": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether user has password or none." })), "hasPendingApprovalRequest": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether user has pending approval request." })), "imageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an image url." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents name of the user." })), "userCustomFieldValues": Schema.optionalKey(Schema.Array(UserCustomFieldValueFullDtoV1).annotate({ "description": "Represents a list of value objects for user’s custom fields." })), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "workCapacity": Schema.optionalKey(Schema.String.annotate({ "description": "Represents work capacity as a time duration in the ISO-8601 format." })), "workingDays": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a list of days of the week." })), "workspaceNumber": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the number of workspace(s) the user is associated to.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "MemberProfileDtoV1" })

export type MemberProfileFullRequestV1 = { readonly "imageUrl"?: string, readonly "name"?: string, readonly "removeProfileImage"?: boolean, readonly "userCustomFields"?: globalThis.ReadonlyArray<UpsertUserCustomFieldRequest>, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "workCapacity"?: string, readonly "workingDays"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY" }

export const MemberProfileFullRequestV1 = Schema.Struct({ "imageUrl": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an image url. A field that can only be updated for limited users." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "This body field is deprecated and can only be updated for limited users. Represents name of the user and can be changed on the CAKE.com Account profile page." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))), "removeProfileImage": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to remove profile image or not. A field that can only be updated for limited users." })), "userCustomFields": Schema.optionalKey(Schema.Array(UpsertUserCustomFieldRequest).annotate({ "description": "Represents a list of upsert user custom field objects." })), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "workCapacity": Schema.optionalKey(Schema.String.annotate({ "description": "Represents work capacity as a time duration in the ISO-8601 format. For example, for a 7hr work day, input should be PT7H." })), "workingDays": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a list of days of the week." })) }).annotate({ "identifier": "MemberProfileFullRequestV1" })

export type EstimateWithOptionsDto = { readonly "active"?: boolean, readonly "estimate"?: number, readonly "includeExpenses"?: boolean, readonly "resetOption"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "type"?: "AUTO" | "MANUAL" }

export const EstimateWithOptionsDto = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean), "estimate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an estimate as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "includeExpenses": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether estimate includes non-billable or not." })), "resetOption": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"]).annotate({ "description": "Represents a reset option enum." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents a project budget estimate object.", "identifier": "EstimateWithOptionsDto" })

export type CostRateDtoV1 = { readonly "amount"?: number, readonly "currency"?: string }

export const CostRateDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "currency": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a currency." })) }).annotate({ "description": "Represents a cost rate object.", "identifier": "CostRateDtoV1" })

export type EstimateDtoV1 = { readonly "estimate"?: string, readonly "type"?: "AUTO" | "MANUAL" }

export const EstimateDtoV1 = Schema.Struct({ "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration estimate." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents a project estimate object.", "identifier": "EstimateDtoV1" })

export type TimeEstimateDto = { readonly "active"?: boolean, readonly "estimate"?: string, readonly "includeNonBillable"?: boolean, readonly "resetOption"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "type"?: "AUTO" | "MANUAL" }

export const TimeEstimateDto = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project duration in milliseconds." })), "includeNonBillable": Schema.optionalKey(Schema.Boolean), "resetOption": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"]).annotate({ "description": "Represents a reset option enum." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents a project time estimate object.", "identifier": "TimeEstimateDto" })

export type ProjectDtoV1 = { readonly "archived": boolean, readonly "billable": boolean, readonly "budgetEstimate"?: EstimateWithOptionsDto, readonly "color": string, readonly "costRate"?: CostRateDtoV1, readonly "duration"?: string, readonly "estimate"?: EstimateDtoV1, readonly "hourlyRate"?: HourlyRateDtoV1, readonly "id": string, readonly "memberships"?: globalThis.ReadonlyArray<MembershipDtoV1>, readonly "name": string, readonly "note"?: string, readonly "public"?: boolean, readonly "template"?: boolean, readonly "timeEstimate"?: TimeEstimateDto, readonly "workspaceId": string }

export const ProjectDtoV1 = Schema.Struct({ "archived": Schema.Boolean.annotate({ "description": "Indicates whether project is archived or not." }), "billable": Schema.Boolean.annotate({ "description": "Indicates whether project is billable or not." }), "budgetEstimate": Schema.optionalKey(EstimateWithOptionsDto), "color": Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }), "costRate": Schema.optionalKey(CostRateDtoV1), "duration": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project duration in milliseconds." })), "estimate": Schema.optionalKey(EstimateDtoV1), "hourlyRate": Schema.optionalKey(HourlyRateDtoV1), "id": Schema.String.annotate({ "description": "Represents project identifier across the system." }), "memberships": Schema.optionalKey(Schema.Array(MembershipDtoV1).annotate({ "description": "Represents a list of membership objects." })), "name": Schema.String, "note": Schema.optionalKey(Schema.String), "public": Schema.optionalKey(Schema.Boolean), "template": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is a template or not." })), "timeEstimate": Schema.optionalKey(TimeEstimateDto), "workspaceId": Schema.String }).annotate({ "identifier": "ProjectDtoV1" })

export type EstimateRequest = { readonly "estimate"?: string, readonly "type"?: "AUTO" | "MANUAL" }

export const EstimateRequest = Schema.Struct({ "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration in ISO-8601 format." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents an estimate request object.", "identifier": "EstimateRequest" })

export type HourlyRateRequestV1 = { readonly "amount": number, readonly "includeApproved"?: boolean, readonly "since"?: string }

export const HourlyRateRequestV1 = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an hourly rate amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "includeApproved": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents if approved time entries' rates should be updated." })), "since": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date and time in yyyy-MM-ddThh:mm:ssZ format." })) }).annotate({ "identifier": "HourlyRateRequestV1" })

export type HourlyRateRequest = { readonly "amount": number, readonly "includeApproved"?: boolean, readonly "since"?: string }

export const HourlyRateRequest = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents a cost rate amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "includeApproved": Schema.optionalKey(Schema.Boolean), "since": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a datetime in yyyy-MM-ddThh:mm:ssZ format." })) }).annotate({ "description": "Represents an hourly rate request object.", "identifier": "HourlyRateRequest" })

export type MembershipRequest = { readonly "hourlyRate"?: HourlyRateRequest, readonly "membershipStatus"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "membershipType"?: "WORKSPACE" | "PROJECT" | "USERGROUP", readonly "userId"?: string }

export const MembershipRequest = Schema.Struct({ "hourlyRate": Schema.optionalKey(HourlyRateRequest), "membershipStatus": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Represents a membership status enum." })), "membershipType": Schema.optionalKey(Schema.Literals(["WORKSPACE", "PROJECT", "USERGROUP"]).annotate({ "description": "Represents membership type enum." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })) }).annotate({ "description": "Represents a list of membership request objects.", "identifier": "MembershipRequest" })

export type CostRateRequest = { readonly "amount"?: number, readonly "includeApproved"?: boolean, readonly "since"?: string, readonly "sinceAsInstant"?: string }

export const CostRateRequest = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an amount as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeApproved": Schema.optionalKey(Schema.Boolean), "since": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a datetime in yyyy-MM-ddThh:mm:ssZ format." })), "sinceAsInstant": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })) }).annotate({ "description": "Represents a cost rate request object.", "identifier": "CostRateRequest" })

export type TaskRequest = { readonly "assigneeId"?: string, readonly "assigneeIds"?: globalThis.ReadonlyArray<string>, readonly "billable"?: boolean, readonly "budgetEstimate"?: number, readonly "costRate"?: CostRateRequest, readonly "estimate"?: string, readonly "hourlyRate"?: HourlyRateRequest, readonly "id"?: string, readonly "name": string, readonly "projectId"?: string, readonly "status"?: string, readonly "userGroupIds"?: globalThis.ReadonlyArray<string> }

export const TaskRequest = Schema.Struct({ "assigneeId": Schema.optionalKey(Schema.String), "assigneeIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of assignee ids for the task." })).annotate({ "description": "Represents list of assignee ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether task is billable or not" })), "budgetEstimate": Schema.optionalKey(Schema.Number.annotate({ "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "costRate": Schema.optionalKey(CostRateRequest), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration estimate." })), "hourlyRate": Schema.optionalKey(HourlyRateRequest), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "name": Schema.String.annotate({ "description": "Represents task name." }), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "status": Schema.optionalKey(Schema.String), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of user group ids for the task." })).annotate({ "description": "Represents list of user group ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents a list of task request objects.", "identifier": "TaskRequest" })

export type ProjectRequest = { readonly "billable"?: boolean, readonly "clientId"?: string, readonly "color"?: string, readonly "costRate"?: CostRateRequestV1, readonly "estimate"?: EstimateRequest, readonly "hourlyRate"?: HourlyRateRequestV1, readonly "isPublic"?: boolean, readonly "memberships"?: globalThis.ReadonlyArray<MembershipRequest>, readonly "name": string, readonly "note"?: string, readonly "tasks"?: globalThis.ReadonlyArray<TaskRequest> }

export const ProjectRequest = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is billable or not." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "costRate": Schema.optionalKey(CostRateRequestV1), "estimate": Schema.optionalKey(EstimateRequest), "hourlyRate": Schema.optionalKey(HourlyRateRequestV1), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is public or not." })), "memberships": Schema.optionalKey(Schema.Array(MembershipRequest).annotate({ "description": "Represents a list of membership request objects." })), "name": Schema.String.annotate({ "description": "Represents a project name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(250).annotate({ "expected": "a string with at most 250 code points" })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project note." }).check(Schema.isMaxCodePoints(16384).annotate({ "expected": "a string with at most 16384 code points" }))), "tasks": Schema.optionalKey(Schema.Array(TaskRequest).annotate({ "description": "Represents a list of task request objects." })) }).annotate({ "identifier": "ProjectRequest" })

export type EstimateResetDto = { readonly "dayOfMonth"?: number, readonly "dayOfWeek"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "hour"?: number, readonly "interval"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "month"?: "JANUARY" | "FEBRUARY" | "MARCH" | "APRIL" | "MAY" | "JUNE" | "JULY" | "AUGUST" | "SEPTEMBER" | "OCTOBER" | "NOVEMBER" | "DECEMBER" }

export const EstimateResetDto = Schema.Struct({ "dayOfMonth": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "dayOfWeek": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])), "hour": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "interval": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"])), "month": Schema.optionalKey(Schema.Literals(["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"])) }).annotate({ "description": "Represents project estimate reset object", "identifier": "EstimateResetDto" })

export type ProjectDtoImplV1 = { readonly "archived"?: boolean, readonly "billable"?: boolean, readonly "budgetEstimate"?: EstimateWithOptionsDto, readonly "clientId"?: string, readonly "clientName"?: string, readonly "color"?: string, readonly "costRate"?: CostRateDtoV1, readonly "duration"?: string, readonly "estimate"?: EstimateDtoV1, readonly "estimateReset"?: EstimateResetDto, readonly "hourlyRate"?: HourlyRateDtoV1, readonly "id"?: string, readonly "isPublic"?: boolean, readonly "isTemplate"?: boolean, readonly "memberships"?: globalThis.ReadonlyArray<MembershipDtoV1>, readonly "name"?: string, readonly "note"?: string, readonly "public"?: boolean, readonly "template"?: boolean, readonly "timeEstimate"?: TimeEstimateDto, readonly "workspaceId"?: string }

export const ProjectDtoImplV1 = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is archived or not." })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is billable or not." })), "budgetEstimate": Schema.optionalKey(EstimateWithOptionsDto), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client name." })), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." })), "costRate": Schema.optionalKey(CostRateDtoV1), "duration": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project duration in milliseconds." })), "estimate": Schema.optionalKey(EstimateDtoV1), "estimateReset": Schema.optionalKey(EstimateResetDto), "hourlyRate": Schema.optionalKey(HourlyRateDtoV1), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "isTemplate": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "memberships": Schema.optionalKey(Schema.Array(MembershipDtoV1).annotate({ "description": "Represents a list of membership objects." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project name." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project note." })), "public": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is public or not." })), "template": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is a template or not." })), "timeEstimate": Schema.optionalKey(TimeEstimateDto), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "ProjectDtoImplV1" })

export type CreateProjectFromTemplateV1 = { readonly "clientId"?: string, readonly "color"?: string, readonly "isPublic"?: boolean, readonly "name": string, readonly "templateProjectId": string }

export const CreateProjectFromTemplateV1 = Schema.Struct({ "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a client identifier across the system." })), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the project is public or not." })), "name": Schema.String.annotate({ "description": "Represents a project name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(250).annotate({ "expected": "a string with at most 250 code points" })), "templateProjectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "CreateProjectFromTemplateV1" })

export type UpdateProjectRequest = { readonly "archived"?: boolean, readonly "billable"?: boolean, readonly "clientId"?: string, readonly "color"?: string, readonly "costRate"?: CostRateRequestV1, readonly "costRateSet"?: boolean, readonly "hourlyRate"?: HourlyRateRequestV1, readonly "hourlyRateSet"?: boolean, readonly "isPublic"?: boolean, readonly "name"?: string, readonly "note"?: string }

export const UpdateProjectRequest = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is archived or not." })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is billable or not." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "costRate": Schema.optionalKey(CostRateRequestV1), "costRateSet": Schema.optionalKey(Schema.Boolean), "hourlyRate": Schema.optionalKey(HourlyRateRequestV1), "hourlyRateSet": Schema.optionalKey(Schema.Boolean), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is public or not.\n\n**Important note:** setting a project to private requires at least a Basic plan.\n If you are on a Free plan, you must explicitly set this value to `true`.\n You can upgrade your current plan to unlock private projects.\n" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(250).annotate({ "expected": "a string with at most 250 code points" }))), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project note." }).check(Schema.isMaxCodePoints(16384).annotate({ "expected": "a string with at most 16384 code points" }))) }).annotate({ "identifier": "UpdateProjectRequest" })

export type CustomFieldProjectDefaultValuesRequest = { readonly "defaultValue"?: Schema.Json, readonly "status"?: "INACTIVE" | "VISIBLE" | "INVISIBLE" }

export const CustomFieldProjectDefaultValuesRequest = Schema.Struct({ "defaultValue": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's default value." })), "status": Schema.optionalKey(Schema.Literals(["INACTIVE", "VISIBLE", "INVISIBLE"]).annotate({ "description": "Represents a custom field status." })) }).annotate({ "identifier": "CustomFieldProjectDefaultValuesRequest" })

export type EstimateWithOptionsRequest = { readonly "active"?: boolean, readonly "estimate"?: number, readonly "includeExpenses"?: boolean, readonly "resetOption"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "type"?: "AUTO" | "MANUAL" }

export const EstimateWithOptionsRequest = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether to set estimate as active or not." })), "estimate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an estimate as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "includeExpenses": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether to include billable expenses." })), "resetOption": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"]).annotate({ "description": "Represents a reset option enum." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents estimate with options request object.", "identifier": "EstimateWithOptionsRequest" })

export type EstimateResetRequest = { readonly "active"?: boolean, readonly "dayOfMonth"?: number, readonly "dayOfWeek"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "hour"?: number, readonly "interval"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "isActive"?: boolean, readonly "month"?: "JANUARY" | "FEBRUARY" | "MARCH" | "APRIL" | "MAY" | "JUNE" | "JULY" | "AUGUST" | "SEPTEMBER" | "OCTOBER" | "NOVEMBER" | "DECEMBER" }

export const EstimateResetRequest = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean), "dayOfMonth": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a day of the month.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(31).annotate({ "expected": "a value less than or equal to 31" }))), "dayOfWeek": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "hour": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an hour of the day in 24 hour time format.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(23).annotate({ "expected": "a value less than or equal to 23" }))), "interval": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"]).annotate({ "description": "Represents a reset option enum." })), "isActive": Schema.optionalKey(Schema.Boolean.annotate({ "writeOnly": true })), "month": Schema.optionalKey(Schema.Literals(["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"]).annotate({ "description": "Represents a month enum." })) }).annotate({ "description": "Represents estimate reset request object.", "identifier": "EstimateResetRequest" })

export type TimeEstimateRequest = { readonly "active"?: boolean, readonly "estimate"?: string, readonly "includeNonBillable"?: boolean, readonly "resetOption"?: "WEEKLY" | "MONTHLY" | "YEARLY", readonly "type"?: "AUTO" | "MANUAL" }

export const TimeEstimateRequest = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether to include only active or inactive estimates." })), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time duration in ISO-8601 format." })), "includeNonBillable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag whether to include non-billable expenses." })), "resetOption": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "YEARLY"]).annotate({ "description": "Represents a reset option enum." })), "type": Schema.optionalKey(Schema.Literals(["AUTO", "MANUAL"]).annotate({ "description": "Represents an estimate type enum." })) }).annotate({ "description": "Represents project time estimate request object.", "identifier": "TimeEstimateRequest" })

export type ProjectEstimateRequest = { readonly "budgetEstimate"?: EstimateWithOptionsRequest, readonly "estimateReset"?: EstimateResetRequest, readonly "timeEstimate"?: TimeEstimateRequest }

export const ProjectEstimateRequest = Schema.Struct({ "budgetEstimate": Schema.optionalKey(EstimateWithOptionsRequest), "estimateReset": Schema.optionalKey(EstimateResetRequest), "timeEstimate": Schema.optionalKey(TimeEstimateRequest) }).annotate({ "identifier": "ProjectEstimateRequest" })

export type AddUsersToProjectRequestV1 = { readonly "remove"?: boolean, readonly "userGroups"?: UserGroupIdsSchema, readonly "userIds"?: globalThis.ReadonlyArray<string> }

export const AddUsersToProjectRequestV1 = Schema.Struct({ "remove": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Setting this flag to 'true' will remove the given users from the project." })), "userGroups": Schema.optionalKey(UserGroupIdsSchema), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents array of user ids which should be added/removed." })).annotate({ "description": "Represents array of user ids which should be added/removed." })) }).annotate({ "identifier": "AddUsersToProjectRequestV1" })

export type UserIdWithRatesRequest = { readonly "costRate"?: CostRateRequestV1, readonly "hourlyRate"?: HourlyRateRequestV1, readonly "userId": string }

export const UserIdWithRatesRequest = Schema.Struct({ "costRate": Schema.optionalKey(CostRateRequestV1), "hourlyRate": Schema.optionalKey(HourlyRateRequestV1), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }) }).annotate({ "description": "Represents a list of users with id and rates request objects.", "identifier": "UserIdWithRatesRequest" })

export type UpdateProjectMembershipsRequest = { readonly "memberships": globalThis.ReadonlyArray<UserIdWithRatesRequest>, readonly "userGroups"?: UserGroupIdsSchema }

export const UpdateProjectMembershipsRequest = Schema.Struct({ "memberships": Schema.Array(UserIdWithRatesRequest).annotate({ "description": "Represents a list of users with id and rates request objects." }), "userGroups": Schema.optionalKey(UserGroupIdsSchema) }).annotate({ "identifier": "UpdateProjectMembershipsRequest" })

export type TaskStatus = never

export const TaskStatus = Schema.Never.annotate({ "identifier": "TaskStatus" })

export type TaskDtoV1 = { readonly "assigneeId"?: string, readonly "assigneeIds"?: globalThis.ReadonlyArray<string>, readonly "billable"?: boolean, readonly "budgetEstimate"?: number, readonly "costRate"?: CostRateDtoV1, readonly "duration"?: string, readonly "estimate"?: string, readonly "hourlyRate"?: HourlyRateDtoV1, readonly "id"?: string, readonly "name"?: string, readonly "projectId"?: string, readonly "status"?: TaskStatus, readonly "userGroupIds"?: globalThis.ReadonlyArray<string> }

export const TaskDtoV1 = Schema.Struct({ "assigneeId": Schema.optionalKey(Schema.String), "assigneeIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of assignee ids for the task." })).annotate({ "description": "Represents list of assignee ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a task is billable or not." })), "budgetEstimate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a task budget estimate as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "costRate": Schema.optionalKey(CostRateDtoV1), "duration": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration." })), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration estimate." })), "hourlyRate": Schema.optionalKey(HourlyRateDtoV1), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task name." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "status": Schema.optionalKey(TaskStatus), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of user group ids for the task." })).annotate({ "description": "Represents list of user group ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "TaskDtoV1" })

export type TaskRequestV1 = { readonly "assigneeId"?: string, readonly "assigneeIds"?: globalThis.ReadonlyArray<string>, readonly "budgetEstimate"?: number, readonly "estimate"?: string, readonly "id"?: string, readonly "name": string, readonly "status"?: "ACTIVE" | "DONE" | "ALL", readonly "userGroupIds"?: globalThis.ReadonlyArray<string> }

export const TaskRequestV1 = Schema.Struct({ "assigneeId": Schema.optionalKey(Schema.String), "assigneeIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of assignee ids for the task." })).annotate({ "description": "Represents list of assignee ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "budgetEstimate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a task budget estimate as long.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration estimate in ISO-8601 format." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "name": Schema.String.annotate({ "description": "Represents task name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(1000).annotate({ "expected": "a string with at most 1000 code points" })), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "DONE", "ALL"]).annotate({ "description": "Represents task status." })), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of user group ids for the task." })).annotate({ "description": "Represents list of user group ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "TaskRequestV1" })

export type UpdateTaskRequest = { readonly "assigneeId"?: string, readonly "assigneeIds"?: globalThis.ReadonlyArray<string>, readonly "billable"?: boolean, readonly "budgetEstimate"?: number, readonly "estimate"?: string, readonly "name": string, readonly "status"?: "ACTIVE" | "DONE" | "ALL", readonly "userGroupIds"?: globalThis.ReadonlyArray<string> }

export const UpdateTaskRequest = Schema.Struct({ "assigneeId": Schema.optionalKey(Schema.String), "assigneeIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of assignee ids for the task." })).annotate({ "description": "Represents list of assignee ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a task is billable or not." })), "budgetEstimate": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a task budget estimate as integer.", "format": "int64" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "estimate": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task duration estimate." })), "name": Schema.String.annotate({ "description": "Represents task name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isMaxCodePoints(1000).annotate({ "expected": "a string with at most 1000 code points" })), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "DONE", "ALL"]).annotate({ "description": "Represents task status." })), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents list of user group ids for the task." })).annotate({ "description": "Represents list of user group ids for the task." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "UpdateTaskRequest" })

export type PatchProjectTemplateRequest = { readonly "isTemplate"?: boolean }

export const PatchProjectTemplateRequest = Schema.Struct({ "isTemplate": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is a template or not." })) }).annotate({ "identifier": "PatchProjectTemplateRequest" })

export type AssignmentHydratedDtoV1 = { readonly "billable"?: boolean, readonly "clientId"?: string, readonly "clientName"?: string, readonly "hoursPerDay"?: number, readonly "id"?: string, readonly "note"?: string, readonly "period"?: DateRangeDto, readonly "projectArchived"?: boolean, readonly "projectBillable"?: boolean, readonly "projectColor"?: string, readonly "projectId"?: string, readonly "projectName"?: string, readonly "startTime"?: string, readonly "taskId"?: string, readonly "taskName"?: string, readonly "userId"?: string, readonly "userName"?: string, readonly "workspaceId"?: string }

export const AssignmentHydratedDtoV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment is billable or not." })), "clientId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents client identifier across the system." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project name." })), "hoursPerDay": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents number of hours per day as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents assignment identifier across the system." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents assignment note." })), "period": Schema.optionalKey(DateRangeDto), "projectArchived": Schema.optionalKey(Schema.Boolean), "projectBillable": Schema.optionalKey(Schema.Boolean), "projectColor": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "projectName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project name." })), "startTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents start time in hh:mm:ss format." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "taskName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task name." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user name." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "AssignmentHydratedDtoV1" })

export type AssignmentPerDayDto = { readonly "date"?: string, readonly "hasAssignment"?: boolean }

export const AssignmentPerDayDto = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "hasAssignment": Schema.optionalKey(Schema.Boolean) }).annotate({ "description": "Represents a list of assignment per day objects.", "identifier": "AssignmentPerDayDto" })

export type MilestoneDto = { readonly "date"?: string, readonly "id"?: string, readonly "name"?: string, readonly "projectId"?: string, readonly "workspaceId"?: string }

export const MilestoneDto = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents milestone identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents milestone name." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents a list of milestone objects.", "identifier": "MilestoneDto" })

export type SchedulingProjectsTotalsDtoV1 = { readonly "assignments"?: globalThis.ReadonlyArray<AssignmentPerDayDto>, readonly "clientName"?: string, readonly "milestones"?: globalThis.ReadonlyArray<MilestoneDto>, readonly "projectArchived"?: boolean, readonly "projectBillable"?: boolean, readonly "projectColor"?: string, readonly "projectId"?: string, readonly "projectName"?: string, readonly "taskId"?: string, readonly "taskName"?: string, readonly "totalHours"?: number, readonly "workspaceId"?: string }

export const SchedulingProjectsTotalsDtoV1 = Schema.Struct({ "assignments": Schema.optionalKey(Schema.Array(AssignmentPerDayDto).annotate({ "description": "Represents a list of assignment per day objects." })), "clientName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project name." })), "milestones": Schema.optionalKey(Schema.Array(MilestoneDto).annotate({ "description": "Represents a list of milestone objects." })), "projectArchived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is archived or not." })), "projectBillable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project is billable or not." })), "projectColor": Schema.optionalKey(Schema.String.annotate({ "description": "Color format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "projectName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project name." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "taskName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task name." })), "totalHours": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents project total hours as double.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "SchedulingProjectsTotalsDtoV1" })

export type ProjectTotalsRequestV1 = { readonly "end": string, readonly "page"?: number, readonly "pageSize"?: number, readonly "search"?: string, readonly "start": string, readonly "statusFilter"?: "PUBLISHED" | "UNPUBLISHED" | "ALL" }

export const ProjectTotalsRequestV1 = Schema.Struct({ "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isLessThanOrEqualTo(200).annotate({ "expected": "a value less than or equal to 200" }))), "search": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a term for searching projects and clients by name." })), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "statusFilter": Schema.optionalKey(Schema.Literals(["PUBLISHED", "UNPUBLISHED", "ALL"]).annotate({ "description": "Filters assignments by status." })) }).annotate({ "identifier": "ProjectTotalsRequestV1" })

export type ContainsUsersFilterRequestV1 = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "sourceType"?: "USER_GROUP", readonly "status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "statuses"?: globalThis.ReadonlyArray<"PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL"> }

export const ContainsUsersFilterRequestV1 = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "sourceType": Schema.optionalKey(Schema.Literal("USER_GROUP").annotate({ "description": "Valid authorization source type." })), "status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Filters entities by status." })), "statuses": Schema.optionalKey(Schema.Array(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Valid array of membership statuses." })).annotate({ "description": "Valid array of membership statuses." })) }).annotate({ "description": "Represents a user filter request object.", "identifier": "ContainsUsersFilterRequestV1" })

export type ContainsUserGroupFilterRequestV1 = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL" }

export const ContainsUserGroupFilterRequestV1 = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Filter type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of filter identifiers." })).annotate({ "description": "Represents a list of filter identifiers." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "Filters entities by status." })) }).annotate({ "description": "Represents a user group filter request object.", "identifier": "ContainsUserGroupFilterRequestV1" })

export type PublishAssignmentsRequestV1 = { readonly "end": string, readonly "notifyUsers"?: boolean, readonly "search"?: string, readonly "start": string, readonly "userFilter"?: ContainsUsersFilterRequestV1, readonly "userGroupFilter"?: ContainsUserGroupFilterRequestV1, readonly "viewType"?: "PROJECTS" | "TEAM" | "ALL" }

export const PublishAssignmentsRequestV1 = Schema.Struct({ "end": Schema.String.annotate({ "description": "Represents end date in yyyy-MM-ddThh:mm:ssZ format." }), "notifyUsers": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to notify users when assignment is published." })), "search": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a search string." })), "start": Schema.String.annotate({ "description": "Represents start date in yyyy-MM-ddThh:mm:ssZ format." }), "userFilter": Schema.optionalKey(ContainsUsersFilterRequestV1), "userGroupFilter": Schema.optionalKey(ContainsUserGroupFilterRequestV1), "viewType": Schema.optionalKey(Schema.Literals(["PROJECTS", "TEAM", "ALL"]).annotate({ "description": "Represents view type." })) }).annotate({ "identifier": "PublishAssignmentsRequestV1" })

export type RecurringFrequency = never

export const RecurringFrequency = Schema.Never.annotate({ "identifier": "RecurringFrequency" })

export type MonthlyRecurringType = never

export const MonthlyRecurringType = Schema.Never.annotate({ "identifier": "MonthlyRecurringType" })

export type RecurringEndType = never

export const RecurringEndType = Schema.Never.annotate({ "identifier": "RecurringEndType" })

export type CreateRecurringAssignmentRequestV1 = { readonly "frequency"?: RecurringFrequency, readonly "interval"?: number | null, readonly "monthlyRecurringType"?: MonthlyRecurringType, readonly "occurrences"?: number | null, readonly "recurringEndType"?: RecurringEndType, readonly "repeat"?: boolean, readonly "until"?: string, readonly "weeks"?: number }

export const CreateRecurringAssignmentRequestV1 = Schema.Struct({ "frequency": Schema.optionalKey(RecurringFrequency), "interval": Schema.optionalKey(Schema.Union([Schema.Int.check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(2).annotate({ "expected": "a value less than or equal to 2" })), Schema.Null]).annotate({ "description": "Represents interval for recurring (1 - every week/month, 2 - biweekly).", "format": "int32" })), "monthlyRecurringType": Schema.optionalKey(MonthlyRecurringType), "occurrences": Schema.optionalKey(Schema.Union([Schema.Int.check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(99).annotate({ "expected": "a value less than or equal to 99" })), Schema.Null]).annotate({ "description": "Indicates number of occurrences for assignment.", "format": "int32" })), "recurringEndType": Schema.optionalKey(RecurringEndType), "repeat": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the assignment is recurring. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `recurringEndType`, `until`, and `occurrences`." })), "until": Schema.optionalKey(Schema.String.annotate({ "description": "Date by which recurring assignments will be created", "format": "date-time" })), "weeks": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents number of weeks for this assignment. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `recurringEndType`, `until`, and `occurrences`.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "CreateRecurringAssignmentRequestV1" })

export type AssignmentCreateRequestV1 = { readonly "billable"?: boolean, readonly "end": string, readonly "hoursPerDay": number, readonly "includeNonWorkingDays"?: boolean, readonly "note"?: string, readonly "projectId": string, readonly "recurringAssignment"?: CreateRecurringAssignmentRequestV1, readonly "start": string, readonly "startTime"?: string, readonly "taskId"?: string, readonly "userId": string }

export const AssignmentCreateRequestV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment is billable or not." })), "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }), "hoursPerDay": Schema.Number.annotate({ "description": "Represents assignment total hours per day.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })), "includeNonWorkingDays": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to include non-working days or not." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an assignment note." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "recurringAssignment": Schema.optionalKey(CreateRecurringAssignmentRequestV1), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "startTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a start time in the hh:mm:ss format." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "AssignmentCreateRequestV1" })

export type SchedulingExcludeDay = { readonly "date"?: string, readonly "type"?: "WEEKEND" | "HOLIDAY" | "TIME_OFF" }

export const SchedulingExcludeDay = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a datetimr in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "type": Schema.optionalKey(Schema.Literals(["WEEKEND", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents the scheduling exclude day enum." })) }).annotate({ "description": "Represents a list of excluded days objects", "identifier": "SchedulingExcludeDay" })

export type RecurringAssignmentDtoV1 = { readonly "frequency": RecurringFrequency, readonly "interval"?: number, readonly "monthlyRecurringType"?: MonthlyRecurringType, readonly "occurrences"?: number, readonly "repeat"?: boolean, readonly "seriesId"?: string, readonly "until"?: string, readonly "weeks"?: number }

export const RecurringAssignmentDtoV1 = Schema.Struct({ "frequency": RecurringFrequency, "interval": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents interval for recurring (1 - every week/month, 2 - biweekly).", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(2).annotate({ "expected": "a value less than or equal to 2" }))), "monthlyRecurringType": Schema.optionalKey(MonthlyRecurringType), "occurrences": Schema.optionalKey(Schema.Number.annotate({ "description": "Number of occurrences", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(99).annotate({ "expected": "a value less than or equal to 99" }))), "repeat": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the assignment is recurring. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `until`, and `occurrences`." })), "seriesId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents series identifier." })), "until": Schema.optionalKey(Schema.String.annotate({ "description": "Date by which recurring assignments will be created", "format": "date-time" })), "weeks": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents number of weeks for this assignment. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `until`, and `occurrences`.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "description": "Represents recurring assignment object.", "identifier": "RecurringAssignmentDtoV1" })

export type AssignmentDtoV1 = { readonly "billable"?: boolean, readonly "excludeDays"?: globalThis.ReadonlyArray<SchedulingExcludeDay>, readonly "hoursPerDay"?: number, readonly "id"?: string, readonly "includeNonWorkingDays"?: boolean, readonly "note"?: string, readonly "period"?: DateRangeDto, readonly "projectId"?: string, readonly "published"?: boolean, readonly "recurring"?: RecurringAssignmentDtoV1, readonly "startTime"?: string, readonly "taskId"?: string, readonly "userId"?: string, readonly "workspaceId"?: string }

export const AssignmentDtoV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment is billable or not." })), "excludeDays": Schema.optionalKey(Schema.Array(SchedulingExcludeDay).annotate({ "description": "Represents a list of excluded days objects" }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "hoursPerDay": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents assignment total hours per day.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents assignment identifier across the system." })), "includeNonWorkingDays": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment should include non-working days or not." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents assignment note." })), "period": Schema.optionalKey(DateRangeDto), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "published": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment is published or not." })), "recurring": Schema.optionalKey(RecurringAssignmentDtoV1), "startTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents start time in hh:mm:ss format." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "AssignmentDtoV1" })

export type AssignmentUpdateRequestV1 = { readonly "billable"?: boolean, readonly "end": string, readonly "hoursPerDay"?: number, readonly "includeNonWorkingDays"?: boolean, readonly "note"?: string, readonly "seriesUpdateOption"?: "THIS_ONE" | "THIS_AND_FOLLOWING" | "ALL", readonly "start": string, readonly "startTime"?: string, readonly "taskId"?: string }

export const AssignmentUpdateRequestV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether assignment is billable or not." })), "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }), "hoursPerDay": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents assignment total hours per day.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "includeNonWorkingDays": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to include non-working days or not." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an assignment note." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))), "seriesUpdateOption": Schema.optionalKey(Schema.Literals(["THIS_ONE", "THIS_AND_FOLLOWING", "ALL"]).annotate({ "description": "Valid series option" })), "start": Schema.String.annotate({ "description": "Represents start date in yyyy-MM-ddThh:mm:ssZ format." }), "startTime": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a start time in the hh:mm:ss format." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents task identifier across the system." })) }).annotate({ "identifier": "AssignmentUpdateRequestV1" })

export type RecurringAssignmentRequestV1 = { readonly "frequency"?: RecurringFrequency, readonly "interval"?: number | null, readonly "monthlyRecurringType"?: MonthlyRecurringType, readonly "occurrences"?: number | null, readonly "recurringEndType"?: RecurringEndType, readonly "repeat"?: boolean, readonly "until"?: string, readonly "weeks"?: number }

export const RecurringAssignmentRequestV1 = Schema.Struct({ "frequency": Schema.optionalKey(RecurringFrequency), "interval": Schema.optionalKey(Schema.Union([Schema.Int.check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(2).annotate({ "expected": "a value less than or equal to 2" })), Schema.Null]).annotate({ "description": "Represents interval for recurring (1 - every week/month, 2 - biweekly).", "format": "int32" })), "monthlyRecurringType": Schema.optionalKey(MonthlyRecurringType), "occurrences": Schema.optionalKey(Schema.Union([Schema.Int.check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(99).annotate({ "expected": "a value less than or equal to 99" })), Schema.Null]).annotate({ "description": "Indicates number of occurrences for assignment.", "format": "int32" })), "recurringEndType": Schema.optionalKey(RecurringEndType), "repeat": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the assignment is recurring. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `recurringEndType`, `until`, and `occurrences`." })), "until": Schema.optionalKey(Schema.String.annotate({ "description": "Date by which recurring assignments will be created", "format": "date-time" })), "weeks": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents number of weeks for this assignment. This field is deprecated in favor of a more flexible recurrence model. To define recurrence, use the following fields instead: `frequency`, `interval`, `monthlyRecurringType`, `recurringEndType`, `until`, and `occurrences`.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "identifier": "RecurringAssignmentRequestV1" })

export type GetUserTotalsRequestV1 = { readonly "end": string, readonly "page"?: number, readonly "pageSize"?: number, readonly "search"?: string, readonly "start": string, readonly "statusFilter"?: "PUBLISHED" | "UNPUBLISHED" | "ALL", readonly "userFilter"?: ContainsUsersFilterRequestV1, readonly "userGroupFilter"?: ContainsUserGroupFilterRequestV1 }

export const GetUserTotalsRequestV1 = Schema.Struct({ "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isLessThanOrEqualTo(200).annotate({ "expected": "a value less than or equal to 200" }))), "search": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the keyword for searching users by name or email." })), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "statusFilter": Schema.optionalKey(Schema.Literals(["PUBLISHED", "UNPUBLISHED", "ALL"]).annotate({ "description": "Filters assignments by status." })), "userFilter": Schema.optionalKey(ContainsUsersFilterRequestV1), "userGroupFilter": Schema.optionalKey(ContainsUserGroupFilterRequestV1) }).annotate({ "identifier": "GetUserTotalsRequestV1" })

export type TotalsPerDayDto = { readonly "date"?: string, readonly "totalHours"?: number }

export const TotalsPerDayDto = Schema.Struct({ "date": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "totalHours": Schema.optionalKey(Schema.Number.annotate({ "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }).annotate({ "description": "Represents total hours per day object.", "identifier": "TotalsPerDayDto" })

export type SchedulingUsersTotalsDtoV1 = { readonly "capacityPerDay"?: number, readonly "totalHoursPerDay"?: globalThis.ReadonlyArray<TotalsPerDayDto>, readonly "userId"?: string, readonly "userImage"?: string, readonly "userName"?: string, readonly "userStatus"?: string, readonly "workingDays"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "workspaceId"?: string }

export const SchedulingUsersTotalsDtoV1 = Schema.Struct({ "capacityPerDay": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents capacity per day in seconds. For a 7hr work day, value is 25200.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "totalHoursPerDay": Schema.optionalKey(Schema.Array(TotalsPerDayDto).annotate({ "description": "Represents total hours per day object." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userImage": Schema.optionalKey(Schema.String.annotate({ "description": "Represents url path to user image." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user name." })), "userStatus": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user status." })), "workingDays": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents list of days of the week." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "SchedulingUsersTotalsDtoV1" })

export type CopyAssignmentRequestV1 = { readonly "seriesUpdateOption"?: "THIS_ONE" | "THIS_AND_FOLLOWING" | "ALL", readonly "userId": string }

export const CopyAssignmentRequestV1 = Schema.Struct({ "seriesUpdateOption": Schema.optionalKey(Schema.Literals(["THIS_ONE", "THIS_AND_FOLLOWING", "ALL"]).annotate({ "description": "Represents a series update option." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) }).annotate({ "identifier": "CopyAssignmentRequestV1" })

export type TagDtoV1 = { readonly "archived": boolean, readonly "id": string, readonly "name": string, readonly "workspaceId": string }

export const TagDtoV1 = Schema.Struct({ "archived": Schema.Boolean.annotate({ "description": "Indicates whether a tag is archived or not." }), "id": Schema.String.annotate({ "description": "Represents tag identifier across the system." }), "name": Schema.String.annotate({ "description": "Represents tag name." }), "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) }).annotate({ "identifier": "TagDtoV1" })

export type TagRequest = { readonly "name"?: string }

export const TagRequest = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a tag name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))) }).annotate({ "identifier": "TagRequest" })

export type UpdateTagRequest = { readonly "archived"?: boolean, readonly "name"?: string }

export const UpdateTagRequest = Schema.Struct({ "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a tag will be archived or not." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a tag name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))) }).annotate({ "identifier": "UpdateTagRequest" })

export type TemplateDto = { readonly "id"?: string, readonly "name"?: string, readonly "userId"?: string, readonly "workspaceId"?: string }

export const TemplateDto = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a template identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a template name." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace identifier across the system." })) }).annotate({ "identifier": "TemplateDto" })

export type ProjectTaskTupleRequest = { readonly "projectId": string, readonly "taskId"?: string, readonly "type"?: string }

export const ProjectTaskTupleRequest = Schema.Struct({ "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "type": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry type." })) }).annotate({ "description": "Represents a list of template's projects and tasks.", "identifier": "ProjectTaskTupleRequest" })

export type TemplateRequest = { readonly "name": string, readonly "projectsAndTasks": globalThis.ReadonlyArray<ProjectTaskTupleRequest>, readonly "timeEntryIds"?: globalThis.ReadonlyArray<string>, readonly "timeViewMode"?: string, readonly "weekStart"?: string }

export const TemplateRequest = Schema.Struct({ "name": Schema.String.annotate({ "description": "Represents a template name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "projectsAndTasks": Schema.Array(ProjectTaskTupleRequest).annotate({ "description": "Represents a list of template's projects and tasks." }), "timeEntryIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a set of template time entry ids." })).annotate({ "description": "Represents a set of template time entry ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "timeViewMode": Schema.optionalKey(Schema.String), "weekStart": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a date of the starting day of the week in the yyyy-MM-dd format.", "format": "date" })) }).annotate({ "identifier": "TemplateRequest" })

export type TimeEntryWithCustomFieldsDto = { readonly "billable"?: boolean, readonly "customFieldValues"?: globalThis.ReadonlyArray<CustomFieldValueDto>, readonly "description"?: string, readonly "id"?: string, readonly "projectId"?: string, readonly "tagIds"?: globalThis.ReadonlyArray<string>, readonly "taskId"?: string, readonly "timeInterval"?: TimeIntervalDto, readonly "type"?: "REGULAR" | "BREAK" | "HOLIDAY" | "TIME_OFF", readonly "userId"?: string, readonly "workspaceId"?: string }

export const TimeEntryWithCustomFieldsDto = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable." })), "customFieldValues": Schema.optionalKey(Schema.Array(CustomFieldValueDto).annotate({ "description": "Represents a list of custom field value objects." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry description." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry identifier across the system." })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "tagIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of tag identifiers across the system." })).annotate({ "description": "Represents a list of tag identifiers across the system." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "timeInterval": Schema.optionalKey(TimeIntervalDto), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents a time entry type enum." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace identifier across the system." })) }).annotate({ "description": "Represents a set of template time entries.", "identifier": "TimeEntryWithCustomFieldsDto" })

export type ProjectTaskTupleDto = { readonly "projectId"?: string, readonly "taskId"?: string }

export const ProjectTaskTupleDto = Schema.Struct({ "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })) }).annotate({ "description": "Represents a list of template's projects and tasks.", "identifier": "ProjectTaskTupleDto" })

export type TemplateDtoImpl = { readonly "entries"?: globalThis.ReadonlyArray<TimeEntryWithCustomFieldsDto>, readonly "id"?: string, readonly "name"?: string, readonly "projectsAndTasks"?: globalThis.ReadonlyArray<ProjectTaskTupleDto>, readonly "userId"?: string, readonly "weekStart"?: string, readonly "workspaceId"?: string }

export const TemplateDtoImpl = Schema.Struct({ "entries": Schema.optionalKey(Schema.Array(TimeEntryWithCustomFieldsDto).annotate({ "description": "Represents a set of template time entries." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a template identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a template name." })), "projectsAndTasks": Schema.optionalKey(Schema.Array(ProjectTaskTupleDto).annotate({ "description": "Represents a list of template's projects and tasks." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user identifier across the system." })), "weekStart": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a day of the week.", "format": "date" })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace identifier across the system." })) }).annotate({ "identifier": "TemplateDtoImpl" })

export type TemplatePatchRequest = { readonly "name": string }

export const TemplatePatchRequest = Schema.Struct({ "name": Schema.String.annotate({ "description": "Represents a template name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "TemplatePatchRequest" })

export type CreateCustomAttributeRequest = { readonly "name": string, readonly "namespace": string, readonly "value": string }

export const CreateCustomAttributeRequest = Schema.Struct({ "name": Schema.String.annotate({ "description": "Represents custom attribute name." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "namespace": Schema.String.annotate({ "description": "Represents custom attribute namespace." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "value": Schema.String.annotate({ "description": "Represents custom attribute value." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "description": "Represents a list of create custom field request objects.", "identifier": "CreateCustomAttributeRequest" })

export type UpdateCustomFieldRequest = { readonly "customFieldId": string, readonly "sourceType"?: "WORKSPACE" | "PROJECT" | "TIMEENTRY", readonly "value"?: Schema.Json }

export const UpdateCustomFieldRequest = Schema.Struct({ "customFieldId": Schema.String.annotate({ "description": "Represents custom field identifier across the system." }), "sourceType": Schema.optionalKey(Schema.Literals(["WORKSPACE", "PROJECT", "TIMEENTRY"]).annotate({ "description": "Represents a custom field value source type." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field's value." })) }).annotate({ "description": "Represents a list of value objects for user’s custom fields.", "identifier": "UpdateCustomFieldRequest" })

export type CreateTimeEntryRequest = { readonly "billable"?: boolean, readonly "customAttributes"?: globalThis.ReadonlyArray<CreateCustomAttributeRequest>, readonly "customFields"?: globalThis.ReadonlyArray<UpdateCustomFieldRequest>, readonly "description": string, readonly "end"?: string, readonly "projectId"?: string, readonly "start": string, readonly "tagIds"?: globalThis.ReadonlyArray<string>, readonly "taskId"?: string, readonly "type"?: "REGULAR" | "BREAK" }

export const CreateTimeEntryRequest = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable or not." })), "customAttributes": Schema.optionalKey(Schema.Array(CreateCustomAttributeRequest).annotate({ "description": "Represents a list of create custom field request objects." }).check(Schema.isMinLength(0).annotate({ "expected": "a value with a length of at least 0" })).check(Schema.isMaxLength(10).annotate({ "expected": "a value with a length of at most 10" }))), "customFields": Schema.optionalKey(Schema.Array(UpdateCustomFieldRequest).annotate({ "description": "Represents a list of values for time entry custom fields defined in the workspace settings." }).check(Schema.isMinLength(0).annotate({ "expected": "a value with a length of at least 0" })).check(Schema.isMaxLength(50).annotate({ "expected": "a value with a length of at most 50" }))), "description": Schema.String.annotate({ "description": "Represents time entry description." }).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" })), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an end date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "start": Schema.String.annotate({ "description": "Represents a start date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "tagIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of tag ids." })).annotate({ "description": "Represents a list of tag ids." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK"]).annotate({ "description": "Valid time entry type." })) }).annotate({ "identifier": "CreateTimeEntryRequest" })

export type CustomFieldValueDtoV1 = { readonly "customFieldId"?: string, readonly "name"?: string, readonly "timeEntryId"?: string, readonly "type"?: string, readonly "value"?: Schema.Json }

export const CustomFieldValueDtoV1 = Schema.Struct({ "customFieldId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents custom field name." })), "timeEntryId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry identifier across the system." })), "type": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a custom field value source type." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents custom field value." })) }).annotate({ "description": "Represents a list of custom field value objects.", "identifier": "CustomFieldValueDtoV1" })

export type TimeIntervalDtoV1 = { readonly "duration"?: string | null, readonly "end"?: string | null, readonly "start"?: string, readonly "timeZone"?: string, readonly "zonedEnd"?: string, readonly "zonedStart"?: string }

export const TimeIntervalDtoV1 = Schema.Struct({ "duration": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents a time duration." })), "end": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents an end date in yyyy-MM-ddThh:mm:ssZ format." })), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a start date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the user's timezone." })), "zonedEnd": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the end time in the user's timezone.", "format": "date-time" })), "zonedStart": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the start time in the user's timezone.", "format": "date-time" })) }).annotate({ "description": "Represents a time interval object.", "identifier": "TimeIntervalDtoV1" })

export type TimeEntryDtoImplV1 = { readonly "approvalStatus"?: "PENDING" | "APPROVED" | "UNSUBMITTED" | "REJECTED" | "WITHDRAWN_APPROVAL" | "WITHDRAWN_SUBMISSION" | "PENDING" | "APPROVED" | "UNSUBMITTED", readonly "billable": boolean, readonly "currentApprovalLevel"?: number, readonly "customFieldValues"?: globalThis.ReadonlyArray<CustomFieldValueDtoV1>, readonly "description": string, readonly "detailedApprovalStatus"?: "PENDING" | "APPROVED" | "UNSUBMITTED" | "REJECTED" | "WITHDRAWN_APPROVAL" | "WITHDRAWN_SUBMISSION", readonly "id": string, readonly "isLocked"?: boolean, readonly "kioskId"?: string | null, readonly "projectId"?: string | null, readonly "tagIds"?: globalThis.ReadonlyArray<string> | null, readonly "taskId"?: string | null, readonly "timeInterval": TimeIntervalDtoV1, readonly "type"?: "REGULAR" | "BREAK" | "HOLIDAY" | "TIME_OFF", readonly "userId": string, readonly "workspaceId": string }

export const TimeEntryDtoImplV1 = Schema.Struct({ "approvalStatus": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "UNSUBMITTED", "REJECTED", "WITHDRAWN_APPROVAL", "WITHDRAWN_SUBMISSION", "PENDING", "APPROVED", "UNSUBMITTED"]).annotate({ "description": "Represents the grouped approval status of the time entry. Rejected and withdrawn statuses are grouped as UNSUBMITTED." })), "billable": Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable." }), "currentApprovalLevel": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the current approval level of the time entry in a multi-level approval flow.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "customFieldValues": Schema.optionalKey(Schema.Array(CustomFieldValueDtoV1).annotate({ "description": "Represents a list of custom field value objects." })), "description": Schema.String.annotate({ "description": "Represents time entry description." }), "detailedApprovalStatus": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "UNSUBMITTED", "REJECTED", "WITHDRAWN_APPROVAL", "WITHDRAWN_SUBMISSION"]).annotate({ "description": "Represents the detailed approval status of the time entry." })), "id": Schema.String.annotate({ "description": "Represents time entry identifier across the system." }), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether time entry is locked for modification." })), "kioskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents kiosk identifier across the system." })), "projectId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents project identifier across the system." })), "tagIds": Schema.optionalKey(Schema.Union([Schema.Array(Schema.String), Schema.Null]).annotate({ "description": "Represents a list of tag identifiers across the system." })), "taskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents task identifier across the system." })), "timeInterval": TimeIntervalDtoV1, "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents a time entry type enum." })), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) }).annotate({ "identifier": "TimeEntryDtoImplV1" })

export type GetTimeEntriesByIdsRequest = { readonly "hydrated"?: boolean, readonly "timeEntryIds": globalThis.ReadonlyArray<string> }

export const GetTimeEntriesByIdsRequest = Schema.Struct({ "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether to include additional information of time entries or not." })), "timeEntryIds": Schema.Array(Schema.String.annotate({ "description": "Represents time entry identifiers across the system." })).annotate({ "description": "Represents time entry identifiers across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "GetTimeEntriesByIdsRequest" })

export type TimeEntryWithRatesDtoV1 = { readonly "billable": boolean, readonly "costRate"?: RateDtoV1 | null, readonly "customFieldValues"?: globalThis.ReadonlyArray<CustomFieldValueDtoV1>, readonly "description": string, readonly "hourlyRate"?: RateDtoV1 | null, readonly "id": string, readonly "isLocked"?: boolean, readonly "kioskId"?: string | null, readonly "projectId"?: string | null, readonly "tagIds"?: globalThis.ReadonlyArray<string> | null, readonly "taskId"?: string | null, readonly "timeInterval": TimeIntervalDtoV1, readonly "type"?: "REGULAR" | "BREAK" | "HOLIDAY" | "TIME_OFF", readonly "userId": string, readonly "workspaceId": string }

export const TimeEntryWithRatesDtoV1 = Schema.Struct({ "billable": Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable." }), "costRate": Schema.optionalKey(Schema.Union([RateDtoV1, Schema.Null])), "customFieldValues": Schema.optionalKey(Schema.Array(CustomFieldValueDtoV1).annotate({ "description": "Represents a list of custom field value objects." })), "description": Schema.String.annotate({ "description": "Represents time entry description." }), "hourlyRate": Schema.optionalKey(Schema.Union([RateDtoV1, Schema.Null])), "id": Schema.String.annotate({ "description": "Represents time entry identifier across the system." }), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether time entry is locked for modification." })), "kioskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents kiosk identifier across the system." })), "projectId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents project identifier across the system." })), "tagIds": Schema.optionalKey(Schema.Union([Schema.Array(Schema.String), Schema.Null]).annotate({ "description": "Represents a list of tag identifiers across the system." })), "taskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents task identifier across the system." })), "timeInterval": TimeIntervalDtoV1, "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents a time entry type enum." })), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) }).annotate({ "identifier": "TimeEntryWithRatesDtoV1" })

export type TimeEntryId = { readonly "dateOfCreationFromObjectId"?: string }

export const TimeEntryId = Schema.Struct({ "dateOfCreationFromObjectId": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })) }).annotate({ "description": "Represents a list of invoiced time entry ids", "identifier": "TimeEntryId" })

export type UpdateInvoicedStatusRequest = { readonly "invoiced": boolean, readonly "timeEntryIds": globalThis.ReadonlyArray<TimeEntryId> }

export const UpdateInvoicedStatusRequest = Schema.Struct({ "invoiced": Schema.Boolean.annotate({ "description": "Indicates whether time entry is invoiced or not." }), "timeEntryIds": Schema.Array(TimeEntryId).annotate({ "description": "Represents a list of invoiced time entry ids" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isUnique().annotate({ "expected": "an array with unique items" })) }).annotate({ "identifier": "UpdateInvoicedStatusRequest" })

export type UpdateTimeEntryRequest = { readonly "billable"?: boolean, readonly "customFields"?: globalThis.ReadonlyArray<UpdateCustomFieldRequest>, readonly "description"?: string, readonly "end"?: string, readonly "projectId"?: string, readonly "start": string, readonly "tagIds"?: globalThis.ReadonlyArray<string>, readonly "taskId"?: string, readonly "type"?: "REGULAR" | "BREAK" }

export const UpdateTimeEntryRequest = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable or not." })), "customFields": Schema.optionalKey(Schema.Array(UpdateCustomFieldRequest).annotate({ "description": "Represents a list of value objects for user’s custom fields." }).check(Schema.isMinLength(0).annotate({ "expected": "a value with a length of at least 0" })).check(Schema.isMaxLength(50).annotate({ "expected": "a value with a length of at most 50" }))), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry description." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an end date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "start": Schema.String.annotate({ "description": "Represents a start date in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }), "tagIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of tag ids." })).annotate({ "description": "Represents a list of tag ids." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK"])) }).annotate({ "identifier": "UpdateTimeEntryRequest" })

export type DateRangeV1Request = { readonly "end"?: string, readonly "start"?: string }

export const DateRangeV1Request = Schema.Struct({ "end": Schema.optionalKey(Schema.String.annotate({ "description": "Provide end date in YYYY-MM-DD format. Must be today or a later date." })), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Provide start date in YYYY-MM-DD format." })) }).annotate({ "description": "Represents the date range when the new balance will be usable. If null, this will default to the current day until the same day next year.", "identifier": "DateRangeV1Request" })

export type CreateBalanceAssignmentV1Request = { readonly "balance": number, readonly "dateRange"?: DateRangeV1Request, readonly "note"?: string, readonly "policyId": string, readonly "userIds": globalThis.ReadonlyArray<string> }

export const CreateBalanceAssignmentV1Request = Schema.Struct({ "balance": Schema.Number.annotate({ "description": "Represents the amount of balance to be created", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isLessThanOrEqualTo(10000).annotate({ "expected": "a value less than or equal to 10000" })), "dateRange": Schema.optionalKey(DateRangeV1Request), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents note attached to updating balance." })), "policyId": Schema.String.annotate({ "description": "Represents the identifier of the policy where the balance assignment will be created" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "userIds": Schema.Array(Schema.String.annotate({ "description": "Represents list of users' identifiers whose balance is to be updated." })).annotate({ "description": "Represents list of users' identifiers whose balance is to be updated." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isUnique().annotate({ "expected": "an array with unique items" })) }).annotate({ "identifier": "CreateBalanceAssignmentV1Request" })

export type UpdateBalanceAssignmentV1Request = { readonly "balanceChange": number, readonly "dateRange"?: DateRangeV1Request, readonly "note"?: string }

export const UpdateBalanceAssignmentV1Request = Schema.Struct({ "balanceChange": Schema.Number.annotate({ "description": "Represents the change in balance of the balance assignment", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(-10000).annotate({ "expected": "a value greater than or equal to -10000" })).check(Schema.isLessThanOrEqualTo(10000).annotate({ "expected": "a value less than or equal to 10000" })), "dateRange": Schema.optionalKey(DateRangeV1Request), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents note attached to updating balance." })) }).annotate({ "identifier": "UpdateBalanceAssignmentV1Request" })

export type DeleteBalanceAssignmentV1Request = { readonly "note": string }

export const DeleteBalanceAssignmentV1Request = Schema.Struct({ "note": Schema.String.annotate({ "description": "Represents a note explaining balance deletion" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "DeleteBalanceAssignmentV1Request" })

export type UpdateBalanceRequestV1 = { readonly "dateRange"?: DateRangeV1Request, readonly "note"?: string, readonly "sync"?: boolean, readonly "userIds": globalThis.ReadonlyArray<string>, readonly "value": number }

export const UpdateBalanceRequestV1 = Schema.Struct({ "dateRange": Schema.optionalKey(DateRangeV1Request), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a new balance note value." })), "sync": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the call should be executed synchronously. By default, call is done asynchronously" })), "userIds": Schema.Array(Schema.String.annotate({ "description": "Represents the list of users' identifiers whose balance is to be updated." })).annotate({ "description": "Represents the list of users' identifiers whose balance is to be updated." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isUnique().annotate({ "expected": "an array with unique items" })), "value": Schema.Number.annotate({ "description": "Represents the change in balance value.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(-10000).annotate({ "expected": "a value greater than or equal to -10000" })).check(Schema.isLessThanOrEqualTo(10000).annotate({ "expected": "a value less than or equal to 10000" })) }).annotate({ "identifier": "UpdateBalanceRequestV1" })

export type PolicyApprovalDto = { readonly "requiresApproval"?: boolean, readonly "specificMembers"?: boolean, readonly "teamManagers"?: boolean, readonly "userIds"?: globalThis.ReadonlyArray<string> }

export const PolicyApprovalDto = Schema.Struct({ "requiresApproval": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether it requires approval" })), "specificMembers": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether it requires specific members" })), "teamManagers": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether it requires team manager's approval" })), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents set of user's identifier across the system" })).annotate({ "description": "Represents set of user's identifier across the system" }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents approval settings.", "identifier": "PolicyApprovalDto" })

export type AutomaticAccrualDto = { readonly "amount"?: number, readonly "period"?: "MONTH" | "YEAR", readonly "timeUnit"?: "DAYS" | "HOURS" }

export const AutomaticAccrualDto = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents automatic accrual's amount", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "period": Schema.optionalKey(Schema.Literals(["MONTH", "YEAR"]).annotate({ "description": "Represents automatic accrual's period" })), "timeUnit": Schema.optionalKey(Schema.Literals(["DAYS", "HOURS"]).annotate({ "description": "Represents automatic accrual's time unit" })) }).annotate({ "description": "Represents automatic approval settings.", "identifier": "AutomaticAccrualDto" })

export type NegativeBalanceDto = { readonly "amount"?: number, readonly "period"?: string, readonly "shouldReset"?: boolean, readonly "timeUnit"?: string }

export const NegativeBalanceDto = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "period": Schema.optionalKey(Schema.String), "shouldReset": Schema.optionalKey(Schema.Boolean), "timeUnit": Schema.optionalKey(Schema.String) }).annotate({ "description": "Represents the data about negative balance including amount, time unit and period.", "identifier": "NegativeBalanceDto" })

export type PolicyDtoV1 = { readonly "allowHalfDay"?: boolean, readonly "allowNegativeBalance"?: boolean, readonly "approve"?: PolicyApprovalDto, readonly "archived"?: boolean, readonly "automaticAccrual"?: AutomaticAccrualDto, readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationDto, readonly "color"?: string, readonly "everyoneIncludingNew"?: boolean, readonly "icon"?: "UMBRELLA" | "SNOWFLAKE" | "FAMILY" | "PLANE" | "STETHOSCOPE" | "HEALTH_METRICS" | "CHILDCARE" | "LUGGAGE" | "MONETIZATION" | "CALENDAR", readonly "id"?: string, readonly "name"?: string, readonly "negativeBalance"?: NegativeBalanceDto, readonly "projectId"?: string, readonly "timeUnit"?: "DAYS" | "HOURS", readonly "userGroupIds"?: globalThis.ReadonlyArray<string>, readonly "userIds"?: globalThis.ReadonlyArray<string>, readonly "workspaceId"?: string }

export const PolicyDtoV1 = Schema.Struct({ "allowHalfDay": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the half day is allowed." })), "allowNegativeBalance": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the negative balance is allowed." })), "approve": Schema.optionalKey(PolicyApprovalDto), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the policy is archived." })), "automaticAccrual": Schema.optionalKey(AutomaticAccrualDto), "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationDto), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the color assigned to the policy." })), "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the policy is applied to future new users." })), "icon": Schema.optionalKey(Schema.Literals(["UMBRELLA", "SNOWFLAKE", "FAMILY", "PLANE", "STETHOSCOPE", "HEALTH_METRICS", "CHILDCARE", "LUGGAGE", "MONETIZATION", "CALENDAR"]).annotate({ "description": "Represents the icon assigned to the policy." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents policy identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the name of the policy." })), "negativeBalance": Schema.optionalKey(NegativeBalanceDto), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "timeUnit": Schema.optionalKey(Schema.Literals(["DAYS", "HOURS"]).annotate({ "description": "Represents the time unit of the policy." })), "userGroupIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents user groups' identifiers across the system. Indicates which user groups are included in the policy." })).annotate({ "description": "Represents user groups' identifiers across the system. Indicates which user groups are included in the policy." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents users' identifiers across the system. Indicates which users are included in the policy." })).annotate({ "description": "Represents users' identifiers across the system. Indicates which users are included in the policy." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "PolicyDtoV1" })

export type AutomaticAccrualRequest = { readonly "amount": number, readonly "period"?: "MONTH" | "YEAR" }

export const AutomaticAccrualRequest = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents amount of automatic accrual.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "period": Schema.optionalKey(Schema.Literals(["MONTH", "YEAR"]).annotate({ "description": "Represents automatic accrual period." })) }).annotate({ "description": "Provide automatic accrual settings.", "identifier": "AutomaticAccrualRequest" })

export type NegativeBalanceRequest = { readonly "amount": number, readonly "period"?: "MONTH" | "YEAR", readonly "shouldReset"?: boolean }

export const NegativeBalanceRequest = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents negative balance amount.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })), "period": Schema.optionalKey(Schema.Literals(["MONTH", "YEAR"]).annotate({ "description": "Represents negative balance period." })), "shouldReset": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether negative balance should be reset at the end of the negative balance period." })) }).annotate({ "description": "Provide the negative balance data you would like to use for updating the policy.", "identifier": "NegativeBalanceRequest" })

export type CreatePolicyRequestV1 = { readonly "allowHalfDay"?: boolean, readonly "allowNegativeBalance"?: boolean, readonly "approve": PolicyApprovalDto, readonly "archived"?: boolean, readonly "automaticAccrual"?: AutomaticAccrualRequest, readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationRequest, readonly "color"?: string, readonly "everyoneIncludingNew"?: boolean, readonly "hasExpiration"?: boolean, readonly "icon"?: "UMBRELLA" | "SNOWFLAKE" | "FAMILY" | "PLANE" | "STETHOSCOPE" | "HEALTH_METRICS" | "CHILDCARE" | "LUGGAGE" | "MONETIZATION" | "CALENDAR", readonly "name": string, readonly "negativeBalance"?: NegativeBalanceRequest, readonly "timeUnit"?: "DAYS" | "HOURS", readonly "userGroups"?: UserGroupIdsSchema, readonly "users"?: UserIdsSchema }

export const CreatePolicyRequestV1 = Schema.Struct({ "allowHalfDay": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether policy allows half days." })), "allowNegativeBalance": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether policy allows negative balances." })), "approve": PolicyApprovalDto, "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether policy is archived." })), "automaticAccrual": Schema.optionalKey(AutomaticAccrualRequest), "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationRequest), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Provide color in format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "everyoneIncludingNew": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the policy is to be applied to future new users." })), "hasExpiration": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the policy balance should have expiration" })), "icon": Schema.optionalKey(Schema.Literals(["UMBRELLA", "SNOWFLAKE", "FAMILY", "PLANE", "STETHOSCOPE", "HEALTH_METRICS", "CHILDCARE", "LUGGAGE", "MONETIZATION", "CALENDAR"]).annotate({ "description": "Provide icon." })), "name": Schema.String.annotate({ "description": "Represents a name of new policy." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" })), "negativeBalance": Schema.optionalKey(NegativeBalanceRequest), "timeUnit": Schema.optionalKey(Schema.Literals(["DAYS", "HOURS"]).annotate({ "description": "Indicates time unit of the policy. " })), "userGroups": Schema.optionalKey(UserGroupIdsSchema), "users": Schema.optionalKey(UserIdsSchema) }).annotate({ "identifier": "CreatePolicyRequestV1" })

export type UpdatePolicyRequestV1 = { readonly "allowHalfDay": boolean, readonly "allowNegativeBalance": boolean, readonly "approve": PolicyApprovalDto, readonly "archived": boolean, readonly "automaticAccrual"?: AutomaticAccrualRequest, readonly "automaticTimeEntryCreation"?: AutomaticTimeEntryCreationRequest, readonly "color"?: string, readonly "everyoneIncludingNew": boolean, readonly "hasExpiration": boolean, readonly "icon"?: "UMBRELLA" | "SNOWFLAKE" | "FAMILY" | "PLANE" | "STETHOSCOPE" | "HEALTH_METRICS" | "CHILDCARE" | "LUGGAGE" | "MONETIZATION" | "CALENDAR", readonly "name": string, readonly "negativeBalance"?: NegativeBalanceRequest, readonly "toilSyncMethod"?: string, readonly "userGroups"?: UserGroupIdsSchema, readonly "users"?: UserIdsSchema }

export const UpdatePolicyRequestV1 = Schema.Struct({ "allowHalfDay": Schema.Boolean.annotate({ "description": "Indicates whether policy allows half day." }), "allowNegativeBalance": Schema.Boolean.annotate({ "description": "Indicates whether policy allows negative balance." }), "approve": PolicyApprovalDto, "archived": Schema.Boolean.annotate({ "description": "Indicates whether policy is archived." }), "automaticAccrual": Schema.optionalKey(AutomaticAccrualRequest), "automaticTimeEntryCreation": Schema.optionalKey(AutomaticTimeEntryCreationRequest), "color": Schema.optionalKey(Schema.String.annotate({ "description": "Provide color in format ^#(?:[0-9a-fA-F]{6}){1}$. Explanation: A valid color code should start with '#' and consist of six hexadecimal characters, representing a color in hexadecimal format. Color value is in standard RGB hexadecimal format." }).check(Schema.isPattern(new globalThis.RegExp("^#(?:[0-9a-fA-F]{6}){1}$", "u")).annotate({ "expected": "a string matching the RegExp ^#(?:[0-9a-fA-F]{6}){1}$" }))), "everyoneIncludingNew": Schema.Boolean.annotate({ "description": "Indicates whether the policy is shown to new users." }), "hasExpiration": Schema.Boolean.annotate({ "description": "Indicates whether the policy has expiration." }), "icon": Schema.optionalKey(Schema.Literals(["UMBRELLA", "SNOWFLAKE", "FAMILY", "PLANE", "STETHOSCOPE", "HEALTH_METRICS", "CHILDCARE", "LUGGAGE", "MONETIZATION", "CALENDAR"]).annotate({ "description": "Provide icon." })), "name": Schema.String.annotate({ "description": "Provide the name you would like to use for updating the policy." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" })), "negativeBalance": Schema.optionalKey(NegativeBalanceRequest), "toilSyncMethod": Schema.optionalKey(Schema.String.annotate({ "description": "Indicates how changes to users and user groups should also affect related TOIL Policy users and user groups. This defaults to `ADD_NEW_USERS`, which means that when we find new users, we also just add them to the related TOIL Policies." })), "userGroups": Schema.optionalKey(UserGroupIdsSchema), "users": Schema.optionalKey(UserIdsSchema) }).annotate({ "identifier": "UpdatePolicyRequestV1" })

export type ChangePolicyStatusRequestV1 = { readonly "status": "ACTIVE" | "ARCHIVED" | "ALL" }

export const ChangePolicyStatusRequestV1 = Schema.Struct({ "status": Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"]).annotate({ "description": "Provide the status you would like to use for changing the policy." }) }).annotate({ "identifier": "ChangePolicyStatusRequestV1" })

export type PeriodV1Request = { readonly "days"?: number, readonly "end"?: string, readonly "start"?: string }

export const PeriodV1Request = Schema.Struct({ "days": Schema.optionalKey(Schema.Number.annotate({ "description": "Provide number of days.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(999).annotate({ "expected": "a value less than or equal to 999" }))), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Provide end date in YYYY-MM-DD format." })), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Provide start date in YYYY-MM-DD format." })) }).annotate({ "description": "Represents period of time off request including start and end date.", "identifier": "PeriodV1Request" })

export type TimeOffRequestPeriodV1Request = { readonly "halfDayPeriod"?: "FIRST_HALF" | "SECOND_HALF" | "NOT_DEFINED", readonly "isHalfDay"?: boolean, readonly "period": PeriodV1Request, readonly "timeOffHalfDayPeriod"?: "FIRST_HALF" | "SECOND_HALF" | "NOT_DEFINED" }

export const TimeOffRequestPeriodV1Request = Schema.Struct({ "halfDayPeriod": Schema.optionalKey(Schema.Literals(["FIRST_HALF", "SECOND_HALF", "NOT_DEFINED"]).annotate({ "description": "Represents the half day period." })), "isHalfDay": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time off is half day." })), "period": PeriodV1Request, "timeOffHalfDayPeriod": Schema.optionalKey(Schema.Literals(["FIRST_HALF", "SECOND_HALF", "NOT_DEFINED"])) }).annotate({ "description": "Provide the period you would like to use for creating the time off request. If `timeZone` isn't set, it will be aligned with time zone for user in settings. Can be shifted from user time zone with explicit setting of `timeZone`.", "identifier": "TimeOffRequestPeriodV1Request" })

export type CreateTimeOffRequestV1Request = { readonly "note"?: string, readonly "timeOffPeriod": TimeOffRequestPeriodV1Request }

export const CreateTimeOffRequestV1Request = Schema.Struct({ "note": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the note you would like to use for creating the time off request." })), "timeOffPeriod": TimeOffRequestPeriodV1Request }).annotate({ "identifier": "CreateTimeOffRequestV1Request" })

export type TimeOffRequestStatus = { readonly "changedAt"?: string, readonly "changedAtTimeZone"?: string, readonly "changedByUserId"?: string, readonly "changedByUserName"?: string, readonly "changedForUserName"?: string, readonly "note"?: string, readonly "statusType"?: "PENDING" | "APPROVED" | "REJECTED" | "PENDING_CANCELLATION" | "CANCELLED" | "ALL" }

export const TimeOffRequestStatus = Schema.Struct({ "changedAt": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "changedAtTimeZone": Schema.optionalKey(Schema.String), "changedByUserId": Schema.optionalKey(Schema.String), "changedByUserName": Schema.optionalKey(Schema.String), "changedForUserName": Schema.optionalKey(Schema.String), "note": Schema.optionalKey(Schema.String), "statusType": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "REJECTED", "PENDING_CANCELLATION", "CANCELLED", "ALL"])) }).annotate({ "description": "Represents the status of the time off request.", "identifier": "TimeOffRequestStatus" })

export type Period = { readonly "end"?: string, readonly "start"?: string }

export const Period = Schema.Struct({ "end": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })), "start": Schema.optionalKey(Schema.String.annotate({ "format": "date-time" })) }).annotate({ "identifier": "Period" })

export type TimeOffRequestPeriodDto = { readonly "halfDay"?: boolean, readonly "halfDayHours"?: Period, readonly "halfDayPeriod"?: string, readonly "period"?: Period }

export const TimeOffRequestPeriodDto = Schema.Struct({ "halfDay": Schema.optionalKey(Schema.Boolean), "halfDayHours": Schema.optionalKey(Period), "halfDayPeriod": Schema.optionalKey(Schema.String), "period": Schema.optionalKey(Period) }).annotate({ "description": "Represents the period of the time off request.", "identifier": "TimeOffRequestPeriodDto" })

export type TimeOffRequestFullV1Dto = { readonly "balance"?: number, readonly "balanceDiff"?: number, readonly "createdAt"?: string, readonly "id"?: string, readonly "note"?: string, readonly "policyId"?: string, readonly "policyName"?: string, readonly "requesterUserId"?: string, readonly "requesterUserName"?: string, readonly "status"?: TimeOffRequestStatus, readonly "timeOffPeriod"?: TimeOffRequestPeriodDto, readonly "timeUnit"?: "DAYS" | "HOURS", readonly "userEmail"?: string, readonly "userId"?: string, readonly "userName"?: string, readonly "userTimeZone"?: string, readonly "workspaceId"?: string }

export const TimeOffRequestFullV1Dto = Schema.Struct({ "balance": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the time off balance.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "balanceDiff": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the balance difference.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "createdAt": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date when time off request is created. It is in format YYYY-MM-DDTHH:MM:SS.ssssssZ", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time off requester identifier across the system." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the note of the time off request." })), "policyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents policy identifier across the system." })), "policyName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the policy name of the time off request." })), "requesterUserId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents requester user's id." })), "requesterUserName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents requester user's username." })), "status": Schema.optionalKey(TimeOffRequestStatus), "timeOffPeriod": Schema.optionalKey(TimeOffRequestPeriodDto), "timeUnit": Schema.optionalKey(Schema.Literals(["DAYS", "HOURS"]).annotate({ "description": "Represents the time unit of the time off request." })), "userEmail": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's email" })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's username." })), "userTimeZone": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's time zone" })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "TimeOffRequestFullV1Dto" })

export type TimeOffRequestV1Dto = { readonly "balanceDiff"?: number, readonly "createdAt"?: string, readonly "id"?: string, readonly "note"?: string, readonly "policyId"?: string, readonly "status"?: TimeOffRequestStatus, readonly "timeOffPeriod"?: TimeOffRequestPeriodDto, readonly "userId"?: string, readonly "workspaceId"?: string }

export const TimeOffRequestV1Dto = Schema.Struct({ "balanceDiff": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the balance difference", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "createdAt": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date when time off request is created. Date is in format YYYY-MM-DDTHH:MM:SS.ssssssZ", "format": "date-time" })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time off requester identifier across the system." })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the note of the time off request." })), "policyId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents policy identifier across the system." })), "status": Schema.optionalKey(TimeOffRequestStatus), "timeOffPeriod": Schema.optionalKey(TimeOffRequestPeriodDto), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "TimeOffRequestV1Dto" })

export type StatusTimeOffRequestV1Request = { readonly "note"?: string, readonly "status"?: "APPROVED" | "REJECTED" }

export const StatusTimeOffRequestV1Request = Schema.Struct({ "note": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the note you would like to use for changing the time off request." })), "status": Schema.optionalKey(Schema.Literals(["APPROVED", "REJECTED"]).annotate({ "description": "Provide the status you would like to use for changing the time off request." })) }).annotate({ "identifier": "StatusTimeOffRequestV1Request" })

export type GetTimeOffRequestsV1Request = { readonly "end"?: string, readonly "page"?: number, readonly "pageSize"?: number, readonly "start"?: string, readonly "statuses"?: globalThis.ReadonlyArray<"PENDING" | "APPROVED" | "REJECTED" | "PENDING_CANCELLATION" | "CANCELLED" | "ALL">, readonly "userGroups"?: globalThis.ReadonlyArray<string>, readonly "users"?: globalThis.ReadonlyArray<string> }

export const GetTimeOffRequestsV1Request = Schema.Struct({ "end": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the end of the filtering period. Used with `start` to filter for time-off requests periods that occur (fully or partially) within this range. Both parameters must be provided for filtering to take effect. Provide end in format YYYY-MM-DDTHH:MM:SS.ssssssZ", "format": "date-time" })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isLessThanOrEqualTo(1000).annotate({ "expected": "a value less than or equal to 1000" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(200).annotate({ "expected": "a value less than or equal to 200" }))), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the beginning of the filtering period. Used with `end` to filter for time-off requests periods that occur (fully or partially) within this range. Both parameters must be provided for filtering to take effect. Provide start in format YYYY-MM-DDTHH:MM:SS.ssssssZ", "format": "date-time" })), "statuses": Schema.optionalKey(Schema.Array(Schema.Literals(["PENDING", "APPROVED", "REJECTED", "PENDING_CANCELLATION", "CANCELLED", "ALL"]).annotate({ "description": "Filters time off requests by status." })).annotate({ "description": "Filters time off requests by status." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "userGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Provide the user group ids of time off requests." })).annotate({ "description": "Provide the user group ids of time off requests." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "users": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Provide the user ids of time off requests. If empty, will return time off requests of all users (with a maximum of 5000 users)." })).annotate({ "description": "Provide the user ids of time off requests. If empty, will return time off requests of all users (with a maximum of 5000 users)." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "GetTimeOffRequestsV1Request" })

export type TimeOffRequestsWithCountV1Dto = { readonly "count"?: number, readonly "requests"?: globalThis.ReadonlyArray<TimeOffRequestFullV1Dto> }

export const TimeOffRequestsWithCountV1Dto = Schema.Struct({ "count": Schema.optionalKey(Schema.Number.annotate({ "description": "Total count of time off requests.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "requests": Schema.optionalKey(Schema.Array(TimeOffRequestFullV1Dto)) }).annotate({ "identifier": "TimeOffRequestsWithCountV1Dto" })

export type UserRedactedDtoV1 = { readonly "id"?: string, readonly "name"?: string }

export const UserRedactedDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String) }).annotate({ "description": "Represents a list of assigned team managers for this user group.", "identifier": "UserRedactedDtoV1" })

export type UserGroupDtoV1 = { readonly "id"?: string, readonly "name"?: string, readonly "teamManagers"?: globalThis.ReadonlyArray<UserRedactedDtoV1>, readonly "userIds"?: globalThis.ReadonlyArray<string>, readonly "workspaceId"?: string }

export const UserGroupDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user group identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user group name." })), "teamManagers": Schema.optionalKey(Schema.Array(UserRedactedDtoV1).annotate({ "description": "Represents a list of assigned team managers for this user group." })), "userIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of users' identifiers across the system." })).annotate({ "description": "Represents a list of users' identifiers across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace identifier across the system." })) }).annotate({ "identifier": "UserGroupDtoV1" })

export type UserGroupRequest = { readonly "name"?: string }

export const UserGroupRequest = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user group name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))) }).annotate({ "identifier": "UserGroupRequest" })

export type UpdateUserGroupRequest = { readonly "name"?: string }

export const UpdateUserGroupRequest = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user group name." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(100).annotate({ "expected": "a string with at most 100 code points" }))) }).annotate({ "identifier": "UpdateUserGroupRequest" })

export type UserGroupUserRequest = { readonly "userId": string }

export const UserGroupUserRequest = Schema.Struct({ "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) }).annotate({ "identifier": "UserGroupUserRequest" })

export type UpdateTimeEntryBulkRequest = { readonly "billable"?: boolean, readonly "customFields"?: globalThis.ReadonlyArray<UpdateCustomFieldRequest>, readonly "description"?: string, readonly "end"?: string, readonly "id": string, readonly "projectId"?: string, readonly "start"?: string, readonly "tagIds"?: globalThis.ReadonlyArray<string>, readonly "taskId"?: string, readonly "type"?: "REGULAR" | "BREAK" }

export const UpdateTimeEntryBulkRequest = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable or not." })), "customFields": Schema.optionalKey(Schema.Array(UpdateCustomFieldRequest).check(Schema.isMinLength(0).annotate({ "expected": "a value with a length of at least 0" })).check(Schema.isMaxLength(50).annotate({ "expected": "a value with a length of at most 50" }))), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry description." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "id": Schema.String.annotate({ "description": "Represents a time entry identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "tagIds": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents a list of tag ids." })).annotate({ "description": "Represents a list of tag ids." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK"])) }).annotate({ "identifier": "UpdateTimeEntryBulkRequest" })

export type TimeEntryDtoV1 = { readonly "billable"?: boolean, readonly "customFieldValues"?: globalThis.ReadonlyArray<CustomFieldValueDtoV1>, readonly "description"?: string, readonly "id"?: string, readonly "isLocked"?: boolean, readonly "kioskId"?: string | null, readonly "projectId"?: string | null, readonly "tagIds"?: globalThis.ReadonlyArray<string> | null, readonly "taskId"?: string | null, readonly "timeInterval"?: TimeIntervalDtoV1, readonly "type"?: "REGULAR" | "BREAK" | "HOLIDAY" | "TIME_OFF", readonly "userId"?: string, readonly "workspaceId"?: string }

export const TimeEntryDtoV1 = Schema.Struct({ "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether a time entry is billable." })), "customFieldValues": Schema.optionalKey(Schema.Array(CustomFieldValueDtoV1).annotate({ "description": "Represents a list of custom field value objects." })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry description." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time entry identifier across the system." })), "isLocked": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represents whether time entry is locked for modification." })), "kioskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents kiosk identifier across the system." })), "projectId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents project identifier across the system." })), "tagIds": Schema.optionalKey(Schema.Union([Schema.Array(Schema.String), Schema.Null]).annotate({ "description": "Represents a list of tag identifiers across the system." })), "taskId": Schema.optionalKey(Schema.Union([Schema.String, Schema.Null]).annotate({ "description": "Represents task identifier across the system." })), "timeInterval": Schema.optionalKey(TimeIntervalDtoV1), "type": Schema.optionalKey(Schema.Literals(["REGULAR", "BREAK", "HOLIDAY", "TIME_OFF"]).annotate({ "description": "Represents a time entry type enum." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "TimeEntryDtoV1" })

export type StopTimeEntryRequest = { readonly "end": string }

export const StopTimeEntryRequest = Schema.Struct({ "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" }) }).annotate({ "identifier": "StopTimeEntryRequest" })

export type AddUserToWorkspaceRequest = { readonly "email": string }

export const AddUserToWorkspaceRequest = Schema.Struct({ "email": Schema.String.annotate({ "description": "Represents an email address of the user." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "AddUserToWorkspaceRequest" })

export type GetUsersRequestV1 = { readonly "accountStatuses"?: globalThis.ReadonlyArray<string>, readonly "email"?: string, readonly "includeRoles"?: boolean, readonly "memberships"?: "ALL" | "NONE" | "WORKSPACE" | "PROJECT" | "USERGROUP", readonly "name"?: string, readonly "page"?: number, readonly "pageSize"?: number, readonly "projectId"?: string, readonly "roles"?: globalThis.ReadonlyArray<"WORKSPACE_ADMIN" | "OWNER" | "TEAM_MANAGER" | "PROJECT_MANAGER">, readonly "sortColumn"?: "ID" | "EMAIL" | "NAME" | "NAME_LOWERCASE" | "ACCESS" | "HOURLYRATE" | "COSTRATE", readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "userGroups"?: globalThis.ReadonlyArray<string> }

export const GetUsersRequestV1 = Schema.Struct({ "accountStatuses": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of users with the corresponding account status filter. If not, this will only filter ACTIVE, PENDING_EMAIL_VERIFICATION, and NOT_REGISTERED Users." })).annotate({ "description": "If provided, you'll get a filtered list of users with the corresponding account status filter. If not, this will only filter ACTIVE, PENDING_EMAIL_VERIFICATION, and NOT_REGISTERED Users." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "email": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of users that contain the provided string in their email address." })), "includeRoles": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If you pass along includeRoles=true, you'll get each user's detailed manager role (including projects and members for whom they're managers)" })), "memberships": Schema.optionalKey(Schema.Literals(["ALL", "NONE", "WORKSPACE", "PROJECT", "USERGROUP"]).annotate({ "description": "If provided, you'll get all users along with workspaces, groups, or projects they have access to." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of users that contain the provided string in their name." })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a list of users that have access to the project." })), "roles": Schema.optionalKey(Schema.Array(Schema.Literals(["WORKSPACE_ADMIN", "OWNER", "TEAM_MANAGER", "PROJECT_MANAGER"]).annotate({ "description": "If provided, you'll get a filtered list of users that have any of the specified roles. Owners are counted as admins when filtering." })).annotate({ "description": "If provided, you'll get a filtered list of users that have any of the specified roles. Owners are counted as admins when filtering." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "sortColumn": Schema.optionalKey(Schema.Literals(["ID", "EMAIL", "NAME", "NAME_LOWERCASE", "ACCESS", "HOURLYRATE", "COSTRATE"]).annotate({ "description": "Sorting criteria" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "Sorting mode" })), "status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"]).annotate({ "description": "If provided, you'll get a filtered list of users with the corresponding status." })), "userGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a list of users that belong to the specified user group IDs." })).annotate({ "description": "If provided, you'll get a list of users that belong to the specified user group IDs." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "GetUsersRequestV1" })

export type UpdateUserStatusRequest = { readonly "status": "ACTIVE" | "INACTIVE" }

export const UpdateUserStatusRequest = Schema.Struct({ "status": Schema.Literals(["ACTIVE", "INACTIVE"]).annotate({ "description": "Represents membership status." }) }).annotate({ "identifier": "UpdateUserStatusRequest" })

export type UpsertUserCustomFieldRequestV1 = { readonly "value"?: Schema.Json }

export const UpsertUserCustomFieldRequestV1 = Schema.Struct({ "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents custom field value." })) }).annotate({ "identifier": "UpsertUserCustomFieldRequestV1" })

export type RoleRequestV1 = { readonly "entityId": string, readonly "role": "WORKSPACE_ADMIN" | "TEAM_MANAGER" | "PROJECT_MANAGER", readonly "sourceType"?: "USER_GROUP" }

export const RoleRequestV1 = Schema.Struct({ "entityId": Schema.String.annotate({ "description": "Represents an entity identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "role": Schema.Literals(["WORKSPACE_ADMIN", "TEAM_MANAGER", "PROJECT_MANAGER"]).annotate({ "description": "Represents a valid role." }), "sourceType": Schema.optionalKey(Schema.Literal("USER_GROUP").annotate({ "description": "Optional field used to indicate that the target of the operation is a\nuser group, in which case the value USER_GROUP should be used, alongside a valid user group\nID for the entityId field. If omitted, a user ID should be used for the entityId field.\n" })) }).annotate({ "identifier": "RoleRequestV1" })

export type AuthorizationSourceDtoV1 = { readonly "id"?: string, readonly "type"?: "USER_GROUP" }

export const AuthorizationSourceDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents authorization source identifier across the system." })), "type": Schema.optionalKey(Schema.Literal("USER_GROUP").annotate({ "description": "Represents a valid authorization source type." })) }).annotate({ "description": "Represents an authorization data transfer object.", "identifier": "AuthorizationSourceDtoV1" })

export type RoleDtoV1 = { readonly "id"?: string, readonly "name"?: string, readonly "source"?: AuthorizationSourceDtoV1 }

export const RoleDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents role identifier across the system." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a role name." })), "source": Schema.optionalKey(AuthorizationSourceDtoV1) }).annotate({ "description": "Represents a role data transfer object.", "identifier": "RoleDtoV1" })

export type RoleDetailsDtoV1 = { readonly "role"?: RoleDtoV1, readonly "userId"?: string, readonly "workspaceId"?: string }

export const RoleDetailsDtoV1 = Schema.Struct({ "role": Schema.optionalKey(RoleDtoV1), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "identifier": "RoleDetailsDtoV1" })

export type CreateWebhookRequestV1 = { readonly "name"?: string, readonly "triggerSource": globalThis.ReadonlyArray<string>, readonly "triggerSourceType": "PROJECT_ID" | "USER_ID" | "TAG_ID" | "TASK_ID" | "WORKSPACE_ID" | "ASSIGNMENT_ID" | "EXPENSE_ID", readonly "url": string, readonly "webhookEvent": "NEW_PROJECT" | "NEW_TASK" | "NEW_CLIENT" | "NEW_TIMER_STARTED" | "TIMER_STOPPED" | "TIME_ENTRY_UPDATED" | "TIME_ENTRY_DELETED" | "TIME_ENTRY_SPLIT" | "NEW_TIME_ENTRY" | "TIME_ENTRY_RESTORED" | "NEW_TAG" | "USER_DELETED_FROM_WORKSPACE" | "USER_JOINED_WORKSPACE" | "USER_DEACTIVATED_ON_WORKSPACE" | "USER_ACTIVATED_ON_WORKSPACE" | "USER_EMAIL_CHANGED" | "USER_UPDATED" | "NEW_INVOICE" | "INVOICE_UPDATED" | "NEW_APPROVAL_REQUEST" | "APPROVAL_REQUEST_STATUS_UPDATED" | "TIME_OFF_REQUESTED" | "TIME_OFF_REQUEST_UPDATED" | "TIME_OFF_REQUEST_APPROVED" | "TIME_OFF_REQUEST_REJECTED" | "TIME_OFF_REQUEST_STARTED" | "TIME_OFF_REQUEST_WITHDRAWN" | "BALANCE_UPDATED" | "TAG_UPDATED" | "TAG_DELETED" | "TASK_UPDATED" | "CLIENT_UPDATED" | "TASK_DELETED" | "CLIENT_DELETED" | "EXPENSE_RESTORED" | "ASSIGNMENT_CREATED" | "ASSIGNMENT_DELETED" | "ASSIGNMENT_PUBLISHED" | "ASSIGNMENT_UPDATED" | "EXPENSE_CREATED" | "EXPENSE_DELETED" | "EXPENSE_UPDATED" | "PROJECT_UPDATED" | "PROJECT_DELETED" | "USER_GROUP_CREATED" | "USER_GROUP_UPDATED" | "USER_GROUP_DELETED" | "USERS_INVITED_TO_WORKSPACE" | "LIMITED_USERS_ADDED_TO_WORKSPACE" | "COST_RATE_UPDATED" | "BILLABLE_RATE_UPDATED" }

export const CreateWebhookRequestV1 = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a webhook name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(30).annotate({ "expected": "a string with at most 30 code points" }))), "triggerSource": Schema.Array(Schema.String.annotate({ "description": "Represents a list of trigger sources." })).annotate({ "description": "Represents a list of trigger sources." }), "triggerSourceType": Schema.Literals(["PROJECT_ID", "USER_ID", "TAG_ID", "TASK_ID", "WORKSPACE_ID", "ASSIGNMENT_ID", "EXPENSE_ID"]).annotate({ "description": "Represents a webhook event trigger source type." }), "url": Schema.String.annotate({ "description": "Represents a webhook target url." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "webhookEvent": Schema.Literals(["NEW_PROJECT", "NEW_TASK", "NEW_CLIENT", "NEW_TIMER_STARTED", "TIMER_STOPPED", "TIME_ENTRY_UPDATED", "TIME_ENTRY_DELETED", "TIME_ENTRY_SPLIT", "NEW_TIME_ENTRY", "TIME_ENTRY_RESTORED", "NEW_TAG", "USER_DELETED_FROM_WORKSPACE", "USER_JOINED_WORKSPACE", "USER_DEACTIVATED_ON_WORKSPACE", "USER_ACTIVATED_ON_WORKSPACE", "USER_EMAIL_CHANGED", "USER_UPDATED", "NEW_INVOICE", "INVOICE_UPDATED", "NEW_APPROVAL_REQUEST", "APPROVAL_REQUEST_STATUS_UPDATED", "TIME_OFF_REQUESTED", "TIME_OFF_REQUEST_UPDATED", "TIME_OFF_REQUEST_APPROVED", "TIME_OFF_REQUEST_REJECTED", "TIME_OFF_REQUEST_STARTED", "TIME_OFF_REQUEST_WITHDRAWN", "BALANCE_UPDATED", "TAG_UPDATED", "TAG_DELETED", "TASK_UPDATED", "CLIENT_UPDATED", "TASK_DELETED", "CLIENT_DELETED", "EXPENSE_RESTORED", "ASSIGNMENT_CREATED", "ASSIGNMENT_DELETED", "ASSIGNMENT_PUBLISHED", "ASSIGNMENT_UPDATED", "EXPENSE_CREATED", "EXPENSE_DELETED", "EXPENSE_UPDATED", "PROJECT_UPDATED", "PROJECT_DELETED", "USER_GROUP_CREATED", "USER_GROUP_UPDATED", "USER_GROUP_DELETED", "USERS_INVITED_TO_WORKSPACE", "LIMITED_USERS_ADDED_TO_WORKSPACE", "COST_RATE_UPDATED", "BILLABLE_RATE_UPDATED"]).annotate({ "description": "Represents a webhook event type." }) }).annotate({ "identifier": "CreateWebhookRequestV1" })

export type UpdateWebhookRequestV1 = { readonly "name"?: string, readonly "triggerSource": globalThis.ReadonlyArray<string>, readonly "triggerSourceType": "PROJECT_ID" | "USER_ID" | "TAG_ID" | "TASK_ID" | "WORKSPACE_ID" | "ASSIGNMENT_ID" | "EXPENSE_ID", readonly "url": string, readonly "webhookEvent": "NEW_PROJECT" | "NEW_TASK" | "NEW_CLIENT" | "NEW_TIMER_STARTED" | "TIMER_STOPPED" | "TIME_ENTRY_UPDATED" | "TIME_ENTRY_DELETED" | "TIME_ENTRY_SPLIT" | "NEW_TIME_ENTRY" | "TIME_ENTRY_RESTORED" | "NEW_TAG" | "USER_DELETED_FROM_WORKSPACE" | "USER_JOINED_WORKSPACE" | "USER_DEACTIVATED_ON_WORKSPACE" | "USER_ACTIVATED_ON_WORKSPACE" | "USER_EMAIL_CHANGED" | "USER_UPDATED" | "NEW_INVOICE" | "INVOICE_UPDATED" | "NEW_APPROVAL_REQUEST" | "APPROVAL_REQUEST_STATUS_UPDATED" | "TIME_OFF_REQUESTED" | "TIME_OFF_REQUEST_UPDATED" | "TIME_OFF_REQUEST_APPROVED" | "TIME_OFF_REQUEST_REJECTED" | "TIME_OFF_REQUEST_STARTED" | "TIME_OFF_REQUEST_WITHDRAWN" | "BALANCE_UPDATED" | "TAG_UPDATED" | "TAG_DELETED" | "TASK_UPDATED" | "CLIENT_UPDATED" | "TASK_DELETED" | "CLIENT_DELETED" | "EXPENSE_RESTORED" | "ASSIGNMENT_CREATED" | "ASSIGNMENT_DELETED" | "ASSIGNMENT_PUBLISHED" | "ASSIGNMENT_UPDATED" | "EXPENSE_CREATED" | "EXPENSE_DELETED" | "EXPENSE_UPDATED" | "PROJECT_UPDATED" | "PROJECT_DELETED" | "USER_GROUP_CREATED" | "USER_GROUP_UPDATED" | "USER_GROUP_DELETED" | "USERS_INVITED_TO_WORKSPACE" | "LIMITED_USERS_ADDED_TO_WORKSPACE" | "COST_RATE_UPDATED" | "BILLABLE_RATE_UPDATED" }

export const UpdateWebhookRequestV1 = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a webhook name." }).check(Schema.isMinCodePoints(2).annotate({ "expected": "a string with at least 2 code points" })).check(Schema.isMaxCodePoints(30).annotate({ "expected": "a string with at most 30 code points" }))), "triggerSource": Schema.Array(Schema.String.annotate({ "description": "Represents a list of trigger sources." })).annotate({ "description": "Represents a list of trigger sources." }), "triggerSourceType": Schema.Literals(["PROJECT_ID", "USER_ID", "TAG_ID", "TASK_ID", "WORKSPACE_ID", "ASSIGNMENT_ID", "EXPENSE_ID"]).annotate({ "description": "Represents a webhook event trigger source type." }), "url": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "webhookEvent": Schema.Literals(["NEW_PROJECT", "NEW_TASK", "NEW_CLIENT", "NEW_TIMER_STARTED", "TIMER_STOPPED", "TIME_ENTRY_UPDATED", "TIME_ENTRY_DELETED", "TIME_ENTRY_SPLIT", "NEW_TIME_ENTRY", "TIME_ENTRY_RESTORED", "NEW_TAG", "USER_DELETED_FROM_WORKSPACE", "USER_JOINED_WORKSPACE", "USER_DEACTIVATED_ON_WORKSPACE", "USER_ACTIVATED_ON_WORKSPACE", "USER_EMAIL_CHANGED", "USER_UPDATED", "NEW_INVOICE", "INVOICE_UPDATED", "NEW_APPROVAL_REQUEST", "APPROVAL_REQUEST_STATUS_UPDATED", "TIME_OFF_REQUESTED", "TIME_OFF_REQUEST_UPDATED", "TIME_OFF_REQUEST_APPROVED", "TIME_OFF_REQUEST_REJECTED", "TIME_OFF_REQUEST_STARTED", "TIME_OFF_REQUEST_WITHDRAWN", "BALANCE_UPDATED", "TAG_UPDATED", "TAG_DELETED", "TASK_UPDATED", "CLIENT_UPDATED", "TASK_DELETED", "CLIENT_DELETED", "EXPENSE_RESTORED", "ASSIGNMENT_CREATED", "ASSIGNMENT_DELETED", "ASSIGNMENT_PUBLISHED", "ASSIGNMENT_UPDATED", "EXPENSE_CREATED", "EXPENSE_DELETED", "EXPENSE_UPDATED", "PROJECT_UPDATED", "PROJECT_DELETED", "USER_GROUP_CREATED", "USER_GROUP_UPDATED", "USER_GROUP_DELETED", "USERS_INVITED_TO_WORKSPACE", "LIMITED_USERS_ADDED_TO_WORKSPACE", "COST_RATE_UPDATED", "BILLABLE_RATE_UPDATED"]).annotate({ "description": "Represents a webhook event type." }) }).annotate({ "identifier": "UpdateWebhookRequestV1" })

export type WebhookLogSearchRequestV1 = { readonly "from"?: string, readonly "sortByNewest"?: boolean | null, readonly "status"?: "ALL" | "SUCCEEDED" | "FAILED", readonly "to"?: string }

export const WebhookLogSearchRequestV1 = Schema.Struct({ "from": Schema.optionalKey(Schema.String.annotate({ "description": "Represents date and time in yyyy-MM-ddThh:mm:ssZ format. If provided, results will include logs which occurred after this value.", "format": "date-time" })), "sortByNewest": Schema.optionalKey(Schema.Union([Schema.Boolean, Schema.Null]).annotate({ "description": "If set to true, logs will be sorted with most recent first." })), "status": Schema.optionalKey(Schema.Literals(["ALL", "SUCCEEDED", "FAILED"]).annotate({ "description": "Filters logs by status." })), "to": Schema.optionalKey(Schema.String.annotate({ "description": "Represents date and time in yyyy-MM-ddThh:mm:ssZ format. If provided, results will include logs which occurred before this value.", "format": "date-time" })) }).annotate({ "identifier": "WebhookLogSearchRequestV1" })

export type WebhookLogDtoV1 = { readonly "id"?: string, readonly "requestBody"?: string, readonly "respondedAt"?: string, readonly "responseBody"?: string, readonly "statusCode"?: number, readonly "webhookEventStatusId"?: string, readonly "webhookId"?: string }

export const WebhookLogDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents log identifier across the system." })), "requestBody": Schema.optionalKey(Schema.String.annotate({ "description": "Represents request body." })), "respondedAt": Schema.optionalKey(Schema.String.annotate({ "description": "Represents date and time of response." })), "responseBody": Schema.optionalKey(Schema.String.annotate({ "description": "Represents response body." })), "statusCode": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents response status code.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "webhookEventStatusId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents webhook event status identifier across the system." })), "webhookId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents webhook identifier across the system." })) }).annotate({ "identifier": "WebhookLogDtoV1" })

export type WebhookEventStatusWithLatestLogDtoV1 = { readonly "id"?: string, readonly "requestBody"?: string, readonly "respondedAt"?: string, readonly "responseBody"?: string, readonly "retryCount"?: number, readonly "status"?: string, readonly "statusCode"?: number, readonly "webhookId"?: string, readonly "webhookLogId"?: string }

export const WebhookEventStatusWithLatestLogDtoV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents log identifier across the system." })), "requestBody": Schema.optionalKey(Schema.String.annotate({ "description": "Represents request body." })), "respondedAt": Schema.optionalKey(Schema.String.annotate({ "description": "Represents date and time of response." })), "responseBody": Schema.optionalKey(Schema.String.annotate({ "description": "Represents response body." })), "retryCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents how many times we tried to deliver the webhook event.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "status": Schema.optionalKey(Schema.String.annotate({ "description": "Represents delivery status of the webhook event." })), "statusCode": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents response status code.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "webhookId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents log identifier across the system." })), "webhookLogId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents log identifier across the system." })) }).annotate({ "identifier": "WebhookEventStatusWithLatestLogDtoV1" })

export type CompareBalanceFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareBalanceFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents balance of work (difference between overtime and undertime) in hours, multiplied by 100. For example, if desired value is 1.5h, input should be 150." })) }).annotate({ "identifier": "CompareBalanceFilter" })

export type CompareBreakFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareBreakFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents duration of breaks in the day in hours, multiplied by 100. For example, if desired value is 0.5h, input should be 50" })) }).annotate({ "identifier": "CompareBreakFilter" })

export type CompareCapacityFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareCapacityFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents daily work capacity of user in hours, multiplied by 100. For example, if desired value is 7.5h, input should be 750." })) }).annotate({ "identifier": "CompareCapacityFilter" })

export type CompareEndFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareEndFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents end time in 24-hour notation." })) }).annotate({ "identifier": "CompareEndFilter" })

export type CompareOvertimeFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareOvertimeFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents duration of overtime work (difference between work and capacity - if positive) in hours, multiplied by 100. For example, if desired value is 1.5h, input should be 150." })) }).annotate({ "identifier": "CompareOvertimeFilter" })

export type CompareStartFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareStartFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents start time in 24-hour notation." })) }).annotate({ "identifier": "CompareStartFilter" })

export type CompareUndertimeFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareUndertimeFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents duration of undertime work (difference between work and capacity - if negative) in hours, multiplied by 100. For example, if desired value is 1.5h, input should be 150." })) }).annotate({ "identifier": "CompareUndertimeFilter" })

export type CompareWorkFilter = { readonly "filtrationType"?: "EXACTLY" | "LARGER_THAN" | "SMALLER_THAN", readonly "value"?: string }

export const CompareWorkFilter = Schema.Struct({ "filtrationType": Schema.optionalKey(Schema.Literals(["EXACTLY", "LARGER_THAN", "SMALLER_THAN"])), "value": Schema.optionalKey(Schema.String.annotate({ "description": "Represents duration of completed work for day in hours, multiplied by 100. For example, if desired value is 7.5h, input should be 750." })) }).annotate({ "identifier": "CompareWorkFilter" })

export type AttendanceFilterV1 = { readonly "balanceFilters"?: globalThis.ReadonlyArray<CompareBalanceFilter>, readonly "breakFilters"?: globalThis.ReadonlyArray<CompareBreakFilter>, readonly "capacityFilters"?: globalThis.ReadonlyArray<CompareCapacityFilter>, readonly "endFilters"?: globalThis.ReadonlyArray<CompareEndFilter>, readonly "groups"?: globalThis.ReadonlyArray<string>, readonly "hasTimeOff"?: boolean, readonly "overtimeFilters"?: globalThis.ReadonlyArray<CompareOvertimeFilter>, readonly "page"?: number, readonly "pageSize"?: number, readonly "sortColumn"?: "GROUP" | "USER" | "DATE" | "START" | "END" | "BREAK" | "WORK" | "CAPACITY" | "OVERTIME" | "UNDERTIME" | "BALANCE" | "TIME_OFF", readonly "startFilters"?: globalThis.ReadonlyArray<CompareStartFilter>, readonly "undertimeFilters"?: globalThis.ReadonlyArray<CompareUndertimeFilter>, readonly "workFilters"?: globalThis.ReadonlyArray<CompareWorkFilter> }

export const AttendanceFilterV1 = Schema.Struct({ "balanceFilters": Schema.optionalKey(Schema.Array(CompareBalanceFilter)), "breakFilters": Schema.optionalKey(Schema.Array(CompareBreakFilter)), "capacityFilters": Schema.optionalKey(Schema.Array(CompareCapacityFilter)), "endFilters": Schema.optionalKey(Schema.Array(CompareEndFilter)), "groups": Schema.optionalKey(Schema.Array(Schema.String).annotate({ "writeOnly": true })), "hasTimeOff": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, report will include time off hours." })), "overtimeFilters": Schema.optionalKey(Schema.Array(CompareOvertimeFilter)), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Specifies page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Specifies page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "sortColumn": Schema.optionalKey(Schema.Literals(["GROUP", "USER", "DATE", "START", "END", "BREAK", "WORK", "CAPACITY", "OVERTIME", "UNDERTIME", "BALANCE", "TIME_OFF"])), "startFilters": Schema.optionalKey(Schema.Array(CompareStartFilter)), "undertimeFilters": Schema.optionalKey(Schema.Array(CompareUndertimeFilter)), "workFilters": Schema.optionalKey(Schema.Array(CompareWorkFilter)) }).annotate({ "description": "Represents an attendance report filter.", "identifier": "AttendanceFilterV1" })

export type ContainsArchivedFilterV1 = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ACTIVE" | "ARCHIVED" | "ALL" }

export const ContainsArchivedFilterV1 = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Represents a contains type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Filter includes provided list of ids." })).annotate({ "description": "Filter includes provided list of ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"]).annotate({ "description": "Filter entities in 'contains' by their status." })) }).annotate({ "identifier": "ContainsArchivedFilterV1" })

export type CustomFieldFilterV1 = { readonly "id"?: string, readonly "isEmpty"?: boolean, readonly "numberCondition"?: "EQUAL" | "GREATER_THAN" | "LESS_THAN", readonly "type"?: "TXT" | "NUMBER" | "DROPDOWN_SINGLE" | "DROPDOWN_MULTIPLE" | "CHECKBOX" | "LINK", readonly "value"?: Schema.Json }

export const CustomFieldFilterV1 = Schema.Struct({ "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a custom field identifier across the system." })), "isEmpty": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the custom field is empty." })), "numberCondition": Schema.optionalKey(Schema.Literals(["EQUAL", "GREATER_THAN", "LESS_THAN"]).annotate({ "description": "Represents a custom field number condition." })), "type": Schema.optionalKey(Schema.Literals(["TXT", "NUMBER", "DROPDOWN_SINGLE", "DROPDOWN_MULTIPLE", "CHECKBOX", "LINK"]).annotate({ "description": "Represents a type of custom field." })), "value": Schema.optionalKey(Schema.Json.annotate({ "expected": "JSON value", "description": "Represents a custom field value." })) }).annotate({ "description": "Represents list of time entry custom field filter objects.", "identifier": "CustomFieldFilterV1" })

export type AuditFilterV1 = { readonly "duration"?: number, readonly "durationShorter"?: boolean, readonly "withoutProject"?: boolean, readonly "withoutTask"?: boolean }

export const AuditFilterV1 = Schema.Struct({ "duration": Schema.optionalKey(Schema.Number.annotate({ "description": "Represent audit duration.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "durationShorter": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Represent audit duration shorter." })), "withoutProject": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to filter without a project." })), "withoutTask": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether to filter without a task." })) }).annotate({ "identifier": "AuditFilterV1" })

export type DetailedOptionsV1 = { readonly "totals"?: "CALCULATE" | "EXCLUDE" }

export const DetailedOptionsV1 = Schema.Struct({ "totals": Schema.optionalKey(Schema.Literals(["CALCULATE", "EXCLUDE"])) }).annotate({ "identifier": "DetailedOptionsV1" })

export type DetailedFilterV1 = { readonly "auditFilter"?: AuditFilterV1, readonly "options"?: DetailedOptionsV1, readonly "page"?: number, readonly "pageSize"?: number, readonly "sortColumn"?: "ID" | "DESCRIPTION" | "USER" | "DURATION" | "DATE" | "ZONED_DATE" | "NATURAL" | "USER_DATE" }

export const DetailedFilterV1 = Schema.Struct({ "auditFilter": Schema.optionalKey(AuditFilterV1), "options": Schema.optionalKey(DetailedOptionsV1), "page": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "sortColumn": Schema.optionalKey(Schema.Literals(["ID", "DESCRIPTION", "USER", "DURATION", "DATE", "ZONED_DATE", "NATURAL", "USER_DATE"]).annotate({ "description": "If provided, you'll get sorted result by sort column." })) }).annotate({ "description": "Represents a detailed report filter.", "identifier": "DetailedFilterV1" })

export type SummaryFilterV1 = { readonly "groups"?: globalThis.ReadonlyArray<string>, readonly "sortColumn"?: "GROUP" | "DURATION" | "AMOUNT" | "EARNED" | "COST" | "PROFIT", readonly "summaryChartType"?: "BILLABILITY" | "PROJECT" }

export const SummaryFilterV1 = Schema.Struct({ "groups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents group ids" })).annotate({ "description": "Represents group ids" })), "sortColumn": Schema.optionalKey(Schema.Literals(["GROUP", "DURATION", "AMOUNT", "EARNED", "COST", "PROFIT"]).annotate({ "description": "If provided, you'll get sorted result by provided sort column." })), "summaryChartType": Schema.optionalKey(Schema.Literals(["BILLABILITY", "PROJECT"]).annotate({ "description": "If provided, you'll get sorted result by provided summary chart type." })) }).annotate({ "description": "Represents a summary report filter.", "identifier": "SummaryFilterV1" })

export type ContainsTagFilterV1 = { readonly "containedInTimeentry"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ACTIVE" | "ARCHIVED" | "ALL" }

export const ContainsTagFilterV1 = Schema.Struct({ "containedInTimeentry": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "If provided, you'll get result filtered by value of contained in time entry." })), "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Represents a contains type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Filter includes provided list of ids." })).annotate({ "description": "Filter includes provided list of ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"]).annotate({ "description": "Filter entities in 'contains' by their status." })) }).annotate({ "description": "Represents an object for filtering entries by tags.", "identifier": "ContainsTagFilterV1" })

export type ContainsTaskFilterV1 = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ACTIVE" | "ARCHIVED" | "ALL" }

export const ContainsTaskFilterV1 = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Represents a contains type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Filter includes provided list of ids." })).annotate({ "description": "Filter includes provided list of ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"]).annotate({ "description": "Filter entities in 'contains' by their status." })) }).annotate({ "description": "Represents filter criteria for expenses associated with tasks.", "identifier": "ContainsTaskFilterV1" })

export type ContainsUsersFilterV1 = { readonly "contains"?: "CONTAINS" | "DOES_NOT_CONTAIN" | "CONTAINS_ONLY", readonly "ids"?: globalThis.ReadonlyArray<string>, readonly "status"?: "ALL" | "ACTIVE_WITH_PENDING" | "ACTIVE" | "PENDING" | "INACTIVE" }

export const ContainsUsersFilterV1 = Schema.Struct({ "contains": Schema.optionalKey(Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN", "CONTAINS_ONLY"]).annotate({ "description": "Represents a contains type." })), "ids": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Filter includes provided list of ids." })).annotate({ "description": "Filter includes provided list of ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "status": Schema.optionalKey(Schema.Literals(["ALL", "ACTIVE_WITH_PENDING", "ACTIVE", "PENDING", "INACTIVE"]).annotate({ "description": "Filter entities in 'contains' by their status." })) }).annotate({ "identifier": "ContainsUsersFilterV1" })

export type WeeklyFilterV1 = { readonly "group"?: string, readonly "subgroup"?: string }

export const WeeklyFilterV1 = Schema.Struct({ "group": Schema.optionalKey(Schema.String.annotate({ "description": "Weekly filter will include group identifier." })), "subgroup": Schema.optionalKey(Schema.String.annotate({ "description": "Weekly filter will include subgroup identifier." })) }).annotate({ "description": "Represents a weekly report filter.", "identifier": "WeeklyFilterV1" })

export type AttendanceReportFilterV1 = { readonly "amountShown"?: "EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT", readonly "amounts"?: globalThis.ReadonlyArray<"EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT">, readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "archived"?: boolean, readonly "attendanceFilter": AttendanceFilterV1, readonly "billable"?: boolean, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "customFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "dateFormat"?: string, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "description"?: string, readonly "detailedFilter"?: DetailedFilterV1, readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "projects"?: ContainsArchivedFilterV1, readonly "rounding"?: boolean, readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "summaryFilter"?: SummaryFilterV1, readonly "tags"?: ContainsTagFilterV1, readonly "tasks"?: ContainsTaskFilterV1, readonly "timeFormat"?: string, readonly "timeZone"?: string, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyFilter"?: WeeklyFilterV1, readonly "withoutDescription"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const AttendanceReportFilterV1 = Schema.Struct({ "amountShown": Schema.optionalKey(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided amount shown." })), "amounts": Schema.optionalKey(Schema.Array(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]))), "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided approval state." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is archived" })), "attendanceFilter": AttendanceFilterV1, "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is billable" })), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "customFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1)), "dateFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DD" })), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Provide the date range type" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents search term for filtering report entries by description" })), "detailedFilter": Schema.optionalKey(DetailedFilterV1), "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided export type." })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided invoicing state." })), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "rounding": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report filter is rounding" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "If provided, you'll get sorted result by provided sort order." })), "summaryFilter": Schema.optionalKey(SummaryFilterV1), "tags": Schema.optionalKey(ContainsTagFilterV1), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide time in format THH:MM:SS.ssssss" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided time zone." })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided user locale." })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided week start." })), "weeklyFilter": Schema.optionalKey(WeeklyFilterV1), "withoutDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty description" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided zoom level." })) }).annotate({ "identifier": "AttendanceReportFilterV1" })

export type DetailedReportFilterV1 = { readonly "amountShown"?: "EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT", readonly "amounts"?: globalThis.ReadonlyArray<"EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT">, readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "archived"?: boolean, readonly "attendanceFilter"?: AttendanceFilterV1, readonly "billable"?: boolean, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "customFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "dateFormat"?: string, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "description"?: string, readonly "detailedFilter": DetailedFilterV1, readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "projects"?: ContainsArchivedFilterV1, readonly "rounding"?: boolean, readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "summaryFilter"?: SummaryFilterV1, readonly "tags"?: ContainsTagFilterV1, readonly "tasks"?: ContainsTaskFilterV1, readonly "timeFormat"?: string, readonly "timeZone"?: string, readonly "userCustomFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyFilter"?: WeeklyFilterV1, readonly "withoutDescription"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const DetailedReportFilterV1 = Schema.Struct({ "amountShown": Schema.optionalKey(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided amount shown." })), "amounts": Schema.optionalKey(Schema.Array(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]))), "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided approval state." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is archived" })), "attendanceFilter": Schema.optionalKey(AttendanceFilterV1), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is billable" })), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "customFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1)), "dateFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DD" })), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Provide the date range type" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents search term for filtering report entries by description" })), "detailedFilter": DetailedFilterV1, "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided export type." })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided invoicing state." })), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "rounding": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report filter is rounding" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "If provided, you'll get sorted result by provided sort order." })), "summaryFilter": Schema.optionalKey(SummaryFilterV1), "tags": Schema.optionalKey(ContainsTagFilterV1), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide time in format THH:MM:SS.ssssss" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided time zone." })), "userCustomFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1).annotate({ "writeOnly": true })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided user locale." })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided week start." })), "weeklyFilter": Schema.optionalKey(WeeklyFilterV1), "withoutDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty description" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided zoom level." })) }).annotate({ "identifier": "DetailedReportFilterV1" })

export type ExpenseReportFilterV1 = { readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "billable"?: boolean, readonly "categories"?: ContainsArchivedFilterV1, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "note"?: string, readonly "page"?: number, readonly "pageSize"?: number, readonly "projects"?: ContainsArchivedFilterV1, readonly "sortColumn"?: "ID" | "PROJECT" | "USER" | "CATEGORY" | "DATE" | "AMOUNT", readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "tasks"?: ContainsTaskFilterV1, readonly "timeZone"?: string, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "withoutNote"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const ExpenseReportFilterV1 = Schema.Struct({ "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "Represents an approval state" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether report is billable" })), "categories": Schema.optionalKey(ContainsArchivedFilterV1), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Represents date range type of expense report" })), "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "Represents an export type" })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "Represents an invoicing state" })), "note": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a search term for filtering report entries by note" })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "sortColumn": Schema.optionalKey(Schema.Literals(["ID", "PROJECT", "USER", "CATEGORY", "DATE", "AMOUNT"]).annotate({ "description": "Represents expenses sort column" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "Represents a sort order" })), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time zone" })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user locale" })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents week start" })), "withoutNote": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty note" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "Represents a zoom level" })) }).annotate({ "identifier": "ExpenseReportFilterV1" })

export type InvoicingInfo = { readonly "invoiceId"?: string, readonly "manuallyInvoiced"?: boolean }

export const InvoicingInfo = Schema.Struct({ "invoiceId": Schema.optionalKey(Schema.String), "manuallyInvoiced": Schema.optionalKey(Schema.Boolean) }).annotate({ "description": "Expense's invoicing info.", "identifier": "invoicingInfo" })

export type ExpenseReportDtoV1 = { readonly "amount"?: number, readonly "approvalRequestId"?: string, readonly "billable"?: boolean, readonly "categoryHasUnitPrice"?: boolean, readonly "categoryId"?: string, readonly "categoryName"?: string, readonly "categoryUnit"?: string, readonly "date"?: string, readonly "exportFields"?: globalThis.ReadonlyArray<"PROJECT" | "CLIENT" | "TASK" | "DESCRIPTION" | "USER" | "TAGS" | "START_DATE" | "START_TIME" | "END_TIME" | "DURATION" | "BILLABLE_AMOUNT" | "COST_AMOUNT" | "PROFIT" | "EMAIL" | "BILLABLE" | "BILLABLE_H" | "NON_BILLABLE_H" | "END_DATE" | "DECIMAL_DURATION" | "BILLABLE_RATE" | "COST_RATE" | "APPROVAL" | "APPROVAL_SUBMISSION_DATE" | "APPROVAL_SUBMISSION_TIME" | "APPROVAL_DATE" | "APPROVAL_TIME" | "BAR_CHART" | "PIE_CHART_1" | "PIE_CHART_2" | "PIE_CHART_3" | "RTL" | "TOTAL" | "SUBGROUP" | "GROUP" | "DATE" | "TIME" | "CATEGORY" | "NOTE" | "AMOUNT" | "INVOICED" | "INVOICE_ID" | "CATEGORY_NO_OF_UNITS" | "CATEGORY_UNIT" | "KIOSK" | "KIOSK_QR_CODE" | "TYPE" | "BREAK" | "NOTES" | "BILLABLE_TOTAL" | "RECEIPTS" | "EXPENSE_TOTAL" | "DATE_OF_CREATION" | "DATE_OF_APPROVAL" | "NAME" | "ROLE" | "PROJECTS" | "STATUS" | "WEEK_START" | "WORKING_DAYS" | "TEAM_MANAGERS" | "TEAM_MEMBERS" | "DAILY_WORK_CAPACITY" | "VISIBILITY" | "BILLABILITY" | "TASKS" | "TRACKED_H" | "ESTIMATED_H" | "REMAINING_H" | "OVERAGE_H" | "TRACKED_BUDGET" | "ESTIMATED_BUDGET" | "REMAINING_BUDGET" | "OVERAGE_BUDGET" | "PROGRESS" | "RECURRING_ESTIMATE" | "EXPENSES" | "BILLABLE_EXPENSES" | "NON_BILLABLE_EXPENSES" | "ADDITIONAL_FIELDS" | "PROJECT_MEMBERS" | "PROJECT_MANAGER" | "APPROVED_BY" | "ISSUE_DATE" | "DUE_ON" | "BALANCE" | "FOUR_DECIMALS">, readonly "fileId"?: string, readonly "fileName"?: string, readonly "id"?: string, readonly "invoicingInfo"?: InvoicingInfo, readonly "locked"?: boolean, readonly "notes"?: string, readonly "projectColor"?: string, readonly "projectId"?: string, readonly "projectName"?: string, readonly "quantity"?: number, readonly "reportName"?: string, readonly "time"?: string, readonly "userEmail"?: string, readonly "userId"?: string, readonly "userName"?: string, readonly "userStatus"?: string, readonly "workspaceId"?: string }

export const ExpenseReportDtoV1 = Schema.Struct({ "amount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expenses amount.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "approvalRequestId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents approval request identifier across the system." })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the expenses is billable." })), "categoryHasUnitPrice": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether category has unit price." })), "categoryId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents category identifier across the system." })), "categoryName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents category's name." })), "categoryUnit": Schema.optionalKey(Schema.String.annotate({ "description": "Represents category's unit." })), "date": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expenses date in YYYY-MM-DDTHH:MM:SS.ssssssZ format." })), "exportFields": Schema.optionalKey(Schema.Array(Schema.Literals(["PROJECT", "CLIENT", "TASK", "DESCRIPTION", "USER", "TAGS", "START_DATE", "START_TIME", "END_TIME", "DURATION", "BILLABLE_AMOUNT", "COST_AMOUNT", "PROFIT", "EMAIL", "BILLABLE", "BILLABLE_H", "NON_BILLABLE_H", "END_DATE", "DECIMAL_DURATION", "BILLABLE_RATE", "COST_RATE", "APPROVAL", "APPROVAL_SUBMISSION_DATE", "APPROVAL_SUBMISSION_TIME", "APPROVAL_DATE", "APPROVAL_TIME", "BAR_CHART", "PIE_CHART_1", "PIE_CHART_2", "PIE_CHART_3", "RTL", "TOTAL", "SUBGROUP", "GROUP", "DATE", "TIME", "CATEGORY", "NOTE", "AMOUNT", "INVOICED", "INVOICE_ID", "CATEGORY_NO_OF_UNITS", "CATEGORY_UNIT", "KIOSK", "KIOSK_QR_CODE", "TYPE", "BREAK", "NOTES", "BILLABLE_TOTAL", "RECEIPTS", "EXPENSE_TOTAL", "DATE_OF_CREATION", "DATE_OF_APPROVAL", "NAME", "ROLE", "PROJECTS", "STATUS", "WEEK_START", "WORKING_DAYS", "TEAM_MANAGERS", "TEAM_MEMBERS", "DAILY_WORK_CAPACITY", "VISIBILITY", "BILLABILITY", "TASKS", "TRACKED_H", "ESTIMATED_H", "REMAINING_H", "OVERAGE_H", "TRACKED_BUDGET", "ESTIMATED_BUDGET", "REMAINING_BUDGET", "OVERAGE_BUDGET", "PROGRESS", "RECURRING_ESTIMATE", "EXPENSES", "BILLABLE_EXPENSES", "NON_BILLABLE_EXPENSES", "ADDITIONAL_FIELDS", "PROJECT_MEMBERS", "PROJECT_MANAGER", "APPROVED_BY", "ISSUE_DATE", "DUE_ON", "BALANCE", "FOUR_DECIMALS"]).annotate({ "description": "Represents export fields." })).annotate({ "description": "Represents export fields." })), "fileId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents file identifier across the system." })), "fileName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expenses file name." })), "id": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expenses identifier across the system." })), "invoicingInfo": Schema.optionalKey(InvoicingInfo), "locked": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the expenses is locked." })), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expenses note." })), "projectColor": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project's color" })), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project identifier across the system." })), "projectName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents project's name." })), "quantity": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expenses quantity", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "reportName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense name." })), "time": Schema.optionalKey(Schema.String.annotate({ "description": "Represents expense time." })), "userEmail": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's email." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's name." })), "userStatus": Schema.optionalKey(Schema.String.annotate({ "description": "Represents user's status." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents workspace identifier across the system." })) }).annotate({ "description": "Represents list of expenses", "identifier": "ExpenseReportDtoV1" })

export type ExpenseTotalsDtoV1 = { readonly "expensesCount"?: number, readonly "totalAmount"?: number, readonly "totalAmountBillable"?: number }

export const ExpenseTotalsDtoV1 = Schema.Struct({ "expensesCount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents expenses count", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "totalAmount": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents total amount of expenses", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))), "totalAmountBillable": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents total billable amount of expenses", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" }))) }).annotate({ "description": "Represents expense totals", "identifier": "ExpenseTotalsDtoV1" })

export type ExpenseDetailedReportDtoV1 = { readonly "expenses"?: globalThis.ReadonlyArray<ExpenseReportDtoV1>, readonly "totals"?: ExpenseTotalsDtoV1 }

export const ExpenseDetailedReportDtoV1 = Schema.Struct({ "expenses": Schema.optionalKey(Schema.Array(ExpenseReportDtoV1).annotate({ "description": "Represents list of expenses" })), "totals": Schema.optionalKey(ExpenseTotalsDtoV1) }).annotate({ "description": "report", "identifier": "ExpenseDetailedReportDtoV1" })

export type SummaryReportFilterV1 = { readonly "amountShown"?: "EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT", readonly "amounts"?: globalThis.ReadonlyArray<"EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT">, readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "archived"?: boolean, readonly "attendanceFilter"?: AttendanceFilterV1, readonly "billable"?: boolean, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "customFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "dateFormat"?: string, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "description"?: string, readonly "detailedFilter"?: DetailedFilterV1, readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "projects"?: ContainsArchivedFilterV1, readonly "rounding"?: boolean, readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "summaryFilter": SummaryFilterV1, readonly "tags"?: ContainsTagFilterV1, readonly "tasks"?: ContainsTaskFilterV1, readonly "timeFormat"?: string, readonly "timeZone"?: string, readonly "userCustomFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyFilter"?: WeeklyFilterV1, readonly "withoutDescription"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const SummaryReportFilterV1 = Schema.Struct({ "amountShown": Schema.optionalKey(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided amount shown." })), "amounts": Schema.optionalKey(Schema.Array(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]))), "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided approval state." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is archived" })), "attendanceFilter": Schema.optionalKey(AttendanceFilterV1), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is billable" })), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "customFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1)), "dateFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DD" })), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Provide the date range type" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents search term for filtering report entries by description" })), "detailedFilter": Schema.optionalKey(DetailedFilterV1), "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided export type." })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided invoicing state." })), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "rounding": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report filter is rounding" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "If provided, you'll get sorted result by provided sort order." })), "summaryFilter": SummaryFilterV1, "tags": Schema.optionalKey(ContainsTagFilterV1), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide time in format THH:MM:SS.ssssss" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided time zone." })), "userCustomFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1).annotate({ "writeOnly": true })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided user locale." })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided week start." })), "weeklyFilter": Schema.optionalKey(WeeklyFilterV1), "withoutDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty description" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided zoom level." })) }).annotate({ "identifier": "SummaryReportFilterV1" })

export type WeeklyReportFilterV1 = { readonly "amountShown"?: "EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT", readonly "amounts"?: globalThis.ReadonlyArray<"EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT">, readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "archived"?: boolean, readonly "attendanceFilter"?: AttendanceFilterV1, readonly "billable"?: boolean, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "customFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "dateFormat"?: string, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "description"?: string, readonly "detailedFilter"?: DetailedFilterV1, readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "projects"?: ContainsArchivedFilterV1, readonly "rounding"?: boolean, readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "summaryFilter"?: SummaryFilterV1, readonly "tags"?: ContainsTagFilterV1, readonly "tasks"?: ContainsTaskFilterV1, readonly "timeFormat"?: string, readonly "timeZone"?: string, readonly "userCustomFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyFilter": WeeklyFilterV1, readonly "withoutDescription"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const WeeklyReportFilterV1 = Schema.Struct({ "amountShown": Schema.optionalKey(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided amount shown." })), "amounts": Schema.optionalKey(Schema.Array(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]))), "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided approval state." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is archived" })), "attendanceFilter": Schema.optionalKey(AttendanceFilterV1), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is billable" })), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "customFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1)), "dateFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DD" })), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Provide the date range type" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents search term for filtering report entries by description" })), "detailedFilter": Schema.optionalKey(DetailedFilterV1), "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided export type." })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided invoicing state." })), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "rounding": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report filter is rounding" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "If provided, you'll get sorted result by provided sort order." })), "summaryFilter": Schema.optionalKey(SummaryFilterV1), "tags": Schema.optionalKey(ContainsTagFilterV1), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide time in format THH:MM:SS.ssssss" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided time zone." })), "userCustomFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1).annotate({ "writeOnly": true })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided user locale." })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided week start." })), "weeklyFilter": WeeklyFilterV1, "withoutDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty description" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided zoom level." })) }).annotate({ "identifier": "WeeklyReportFilterV1" })

export type ReportFilterV1 = { readonly "amountShown"?: "EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT", readonly "amounts"?: globalThis.ReadonlyArray<"EARNED" | "COST" | "PROFIT" | "HIDE_AMOUNT" | "EXPORT">, readonly "approvalState"?: "APPROVED" | "UNAPPROVED" | "ALL", readonly "archived"?: boolean, readonly "attendanceFilter"?: AttendanceFilterV1, readonly "billable"?: boolean, readonly "clients"?: ContainsArchivedFilterV1, readonly "currency"?: ContainsArchivedFilterV1, readonly "customFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "dateFormat"?: string, readonly "dateRangeEnd": string, readonly "dateRangeStart": string, readonly "dateRangeType"?: "ABSOLUTE" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "LAST_WEEK" | "PAST_TWO_WEEKS" | "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "LAST_YEAR", readonly "description"?: string, readonly "detailedFilter"?: DetailedFilterV1, readonly "exportType"?: "JSON" | "JSON_V1" | "PDF" | "CSV" | "XLSX" | "ZIP", readonly "invoicingState"?: "INVOICED" | "UNINVOICED" | "ALL", readonly "projects"?: ContainsArchivedFilterV1, readonly "rounding"?: boolean, readonly "sortOrder"?: "ASCENDING" | "DESCENDING", readonly "summaryFilter"?: SummaryFilterV1, readonly "tags"?: ContainsTagFilterV1, readonly "tasks"?: ContainsTaskFilterV1, readonly "timeFormat"?: string, readonly "timeZone"?: string, readonly "userCustomFields"?: globalThis.ReadonlyArray<CustomFieldFilterV1>, readonly "userGroups"?: ContainsUsersFilterV1, readonly "userLocale"?: string, readonly "users"?: ContainsUsersFilterV1, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "weeklyFilter"?: WeeklyFilterV1, readonly "withoutDescription"?: boolean, readonly "zoomLevel"?: "WEEK" | "MONTH" | "YEAR" }

export const ReportFilterV1 = Schema.Struct({ "amountShown": Schema.optionalKey(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided amount shown." })), "amounts": Schema.optionalKey(Schema.Array(Schema.Literals(["EARNED", "COST", "PROFIT", "HIDE_AMOUNT", "EXPORT"]))), "approvalState": Schema.optionalKey(Schema.Literals(["APPROVED", "UNAPPROVED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided approval state." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is archived" })), "attendanceFilter": Schema.optionalKey(AttendanceFilterV1), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report is billable" })), "clients": Schema.optionalKey(ContainsArchivedFilterV1), "currency": Schema.optionalKey(ContainsArchivedFilterV1), "customFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1)), "dateFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DD" })), "dateRangeEnd": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeStart": Schema.String.annotate({ "description": "Provide date in format YYYY-MM-DDTHH:MM:SS.ssssss. The system interprets this value based on the user's timezone (provided in the timeZone request parameter or the timezone configured in the user profile)" }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })), "dateRangeType": Schema.optionalKey(Schema.Literals(["ABSOLUTE", "TODAY", "YESTERDAY", "THIS_WEEK", "LAST_WEEK", "PAST_TWO_WEEKS", "THIS_MONTH", "LAST_MONTH", "THIS_YEAR", "LAST_YEAR"]).annotate({ "description": "Provide the date range type" })), "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents search term for filtering report entries by description" })), "detailedFilter": Schema.optionalKey(DetailedFilterV1), "exportType": Schema.optionalKey(Schema.Literals(["JSON", "JSON_V1", "PDF", "CSV", "XLSX", "ZIP"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided export type." })), "invoicingState": Schema.optionalKey(Schema.Literals(["INVOICED", "UNINVOICED", "ALL"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided invoicing state." })), "projects": Schema.optionalKey(ContainsArchivedFilterV1), "rounding": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the report filter is rounding" })), "sortOrder": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"]).annotate({ "description": "If provided, you'll get sorted result by provided sort order." })), "summaryFilter": Schema.optionalKey(SummaryFilterV1), "tags": Schema.optionalKey(ContainsTagFilterV1), "tasks": Schema.optionalKey(ContainsTaskFilterV1), "timeFormat": Schema.optionalKey(Schema.String.annotate({ "description": "Provide time in format THH:MM:SS.ssssss" })), "timeZone": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided time zone." })), "userCustomFields": Schema.optionalKey(Schema.Array(CustomFieldFilterV1).annotate({ "writeOnly": true })), "userGroups": Schema.optionalKey(ContainsUsersFilterV1), "userLocale": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get filtered result including reports with provided user locale." })), "users": Schema.optionalKey(ContainsUsersFilterV1), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided week start." })), "weeklyFilter": Schema.optionalKey(WeeklyFilterV1), "withoutDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to 'true', report will only include entries with empty description" })), "zoomLevel": Schema.optionalKey(Schema.Literals(["WEEK", "MONTH", "YEAR"]).annotate({ "description": "If provided, you'll get filtered result including reports with provided zoom level." })) }).annotate({ "identifier": "ReportFilterV1" })

export type SharedReportRequestV1 = { readonly "filter"?: ReportFilterV1, readonly "fixedDate"?: boolean, readonly "isPublic"?: boolean, readonly "name"?: string, readonly "type"?: "DETAILED" | "WEEKLY" | "SUMMARY" | "SCHEDULED" | "EXPENSE_DETAILED" | "EXPENSE_RECEIPT" | "PTO_REQUESTS" | "TOIL_REQUESTS" | "PTO_BALANCE" | "ATTENDANCE" | "INVOICE_EXPENSE" | "INVOICE_TIME" | "PROJECT" | "TEAM_FULL" | "TEAM_LIMITED" | "TEAM_GROUPS" | "INVOICES" | "KIOSK_PIN_LIST" | "KIOSK_ASSIGNEES" | "USER_DATA_EXPORT", readonly "visibleToUserGroups"?: globalThis.ReadonlyArray<string>, readonly "visibleToUsers"?: globalThis.ReadonlyArray<string> }

export const SharedReportRequestV1 = Schema.Struct({ "filter": Schema.optionalKey(ReportFilterV1), "fixedDate": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the shared report has a fixed date range." })), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the shared report is public or not" })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a shared report's name" })), "type": Schema.optionalKey(Schema.Literals(["DETAILED", "WEEKLY", "SUMMARY", "SCHEDULED", "EXPENSE_DETAILED", "EXPENSE_RECEIPT", "PTO_REQUESTS", "TOIL_REQUESTS", "PTO_BALANCE", "ATTENDANCE", "INVOICE_EXPENSE", "INVOICE_TIME", "PROJECT", "TEAM_FULL", "TEAM_LIMITED", "TEAM_GROUPS", "INVOICES", "KIOSK_PIN_LIST", "KIOSK_ASSIGNEES", "USER_DATA_EXPORT"]).annotate({ "description": "Represent the type of shared report." })), "visibleToUserGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents user group ids." })).annotate({ "description": "Represents user group ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "visibleToUsers": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents user ids." })).annotate({ "description": "Represents user ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "SharedReportRequestV1" })

export type UpdateSharedReportRequestV1 = { readonly "fixedDate"?: boolean, readonly "isPublic"?: boolean, readonly "name": string, readonly "visibleToUserGroups"?: globalThis.ReadonlyArray<string>, readonly "visibleToUsers"?: globalThis.ReadonlyArray<string> }

export const UpdateSharedReportRequestV1 = Schema.Struct({ "fixedDate": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the shared report has a fixed date range." })), "isPublic": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether the shared report is public." })), "name": Schema.String.annotate({ "description": "Represents a shared reports name." }), "visibleToUserGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Provide user groups ids to which the shared report is visible." })).annotate({ "description": "Provide user groups ids to which the shared report is visible." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "visibleToUsers": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Provide user ids to which the shared report is visible." })).annotate({ "description": "Provide user ids to which the shared report is visible." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "identifier": "UpdateSharedReportRequestV1" })

export type Authors = { readonly "authorIds": globalThis.ReadonlyArray<string>, readonly "contains": "CONTAINS" | "DOES_NOT_CONTAIN" }

export const Authors = Schema.Struct({ "authorIds": Schema.Array(Schema.String.annotate({ "description": "Represents a set of author user ids. Include \"SYSTEM\" in this set to retrieve system related audit logs." })).annotate({ "description": "Represents a set of author user ids. Include \"SYSTEM\" in this set to retrieve system related audit logs." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" })), "contains": Schema.Literals(["CONTAINS", "DOES_NOT_CONTAIN"]) }).annotate({ "description": "Represents the audit log author filter.", "identifier": "authors" })

export type AuditLogGetRequestV1 = { readonly "actions": globalThis.ReadonlyArray<"CREATE_TIME_PERSONAL_TIMER" | "CREATE_TIME_PERSONAL_MANUAL" | "CREATE_TIME_IMPORT" | "CREATE_TIME_KIOSK" | "CREATE_TIME_FOR_OTHER" | "RESTORE_TIME" | "RESTORE_TIME_FOR_OTHER" | "UPDATE_TIME_PERSONAL" | "UPDATE_TIME_FOR_OTHER" | "DELETE_TIME_PERSONAL" | "DELETE_TIME_FOR_OTHER" | "CREATE_PROJECT" | "CREATE_PROJECT_IMPORT" | "CREATE_PROJECT_QUICKBOOKS" | "UPDATE_PROJECT" | "DELETE_PROJECT" | "CREATE_TASK" | "CREATE_TASK_IMPORT" | "UPDATE_TASK" | "DELETE_TASK" | "CREATE_CLIENT" | "CREATE_CLIENT_IMPORT" | "CREATE_CLIENT_QUICKBOOKS" | "UPDATE_CLIENT" | "DELETE_CLIENT" | "CREATE_TAG" | "CREATE_TAG_IMPORT" | "UPDATE_TAG" | "DELETE_TAG" | "CREATE_EXPENSE" | "CREATE_EXPENSE_FOR_OTHER" | "RESTORE_EXPENSE" | "RESTORE_EXPENSE_FOR_OTHER" | "UPDATE_EXPENSE" | "UPDATE_EXPENSE_FOR_OTHER" | "DELETE_EXPENSE" | "DELETE_EXPENSE_FOR_OTHER">, readonly "authors": Authors, readonly "end": string, readonly "page"?: number, readonly "page-size"?: number, readonly "start": string }

export const AuditLogGetRequestV1 = Schema.Struct({ "actions": Schema.Array(Schema.Literals(["CREATE_TIME_PERSONAL_TIMER", "CREATE_TIME_PERSONAL_MANUAL", "CREATE_TIME_IMPORT", "CREATE_TIME_KIOSK", "CREATE_TIME_FOR_OTHER", "RESTORE_TIME", "RESTORE_TIME_FOR_OTHER", "UPDATE_TIME_PERSONAL", "UPDATE_TIME_FOR_OTHER", "DELETE_TIME_PERSONAL", "DELETE_TIME_FOR_OTHER", "CREATE_PROJECT", "CREATE_PROJECT_IMPORT", "CREATE_PROJECT_QUICKBOOKS", "UPDATE_PROJECT", "DELETE_PROJECT", "CREATE_TASK", "CREATE_TASK_IMPORT", "UPDATE_TASK", "DELETE_TASK", "CREATE_CLIENT", "CREATE_CLIENT_IMPORT", "CREATE_CLIENT_QUICKBOOKS", "UPDATE_CLIENT", "DELETE_CLIENT", "CREATE_TAG", "CREATE_TAG_IMPORT", "UPDATE_TAG", "DELETE_TAG", "CREATE_EXPENSE", "CREATE_EXPENSE_FOR_OTHER", "RESTORE_EXPENSE", "RESTORE_EXPENSE_FOR_OTHER", "UPDATE_EXPENSE", "UPDATE_EXPENSE_FOR_OTHER", "DELETE_EXPENSE", "DELETE_EXPENSE_FOR_OTHER"]).annotate({ "description": "Represents a set of audit log actions." })).annotate({ "description": "Represents a set of audit log actions." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })).check(Schema.isUnique().annotate({ "expected": "an array with unique items" })), "authors": Authors, "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(50).annotate({ "expected": "a value less than or equal to 50" }))), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }) }).annotate({ "identifier": "AuditLogGetRequestV1" })

export type AuditLogDtoV1 = { readonly "action"?: "CREATE_TIME_PERSONAL_TIMER" | "CREATE_TIME_PERSONAL_MANUAL" | "CREATE_TIME_IMPORT" | "CREATE_TIME_KIOSK" | "CREATE_TIME_FOR_OTHER" | "RESTORE_TIME" | "RESTORE_TIME_FOR_OTHER" | "UPDATE_TIME_PERSONAL" | "UPDATE_TIME_FOR_OTHER" | "DELETE_TIME_PERSONAL" | "DELETE_TIME_FOR_OTHER" | "CREATE_PROJECT" | "CREATE_PROJECT_IMPORT" | "CREATE_PROJECT_QUICKBOOKS" | "UPDATE_PROJECT" | "DELETE_PROJECT" | "CREATE_TASK" | "CREATE_TASK_IMPORT" | "UPDATE_TASK" | "DELETE_TASK" | "CREATE_CLIENT" | "CREATE_CLIENT_IMPORT" | "CREATE_CLIENT_QUICKBOOKS" | "UPDATE_CLIENT" | "DELETE_CLIENT" | "CREATE_TAG" | "CREATE_TAG_IMPORT" | "UPDATE_TAG" | "DELETE_TAG" | "CREATE_EXPENSE" | "CREATE_EXPENSE_FOR_OTHER" | "RESTORE_EXPENSE" | "RESTORE_EXPENSE_FOR_OTHER" | "UPDATE_EXPENSE" | "UPDATE_EXPENSE_FOR_OTHER" | "DELETE_EXPENSE" | "DELETE_EXPENSE_FOR_OTHER", readonly "content"?: string, readonly "previousContent"?: string, readonly "timestamp"?: string, readonly "userEmail"?: string, readonly "userId"?: string, readonly "userName"?: string, readonly "workspaceId"?: string }

export const AuditLogDtoV1 = Schema.Struct({ "action": Schema.optionalKey(Schema.Literals(["CREATE_TIME_PERSONAL_TIMER", "CREATE_TIME_PERSONAL_MANUAL", "CREATE_TIME_IMPORT", "CREATE_TIME_KIOSK", "CREATE_TIME_FOR_OTHER", "RESTORE_TIME", "RESTORE_TIME_FOR_OTHER", "UPDATE_TIME_PERSONAL", "UPDATE_TIME_FOR_OTHER", "DELETE_TIME_PERSONAL", "DELETE_TIME_FOR_OTHER", "CREATE_PROJECT", "CREATE_PROJECT_IMPORT", "CREATE_PROJECT_QUICKBOOKS", "UPDATE_PROJECT", "DELETE_PROJECT", "CREATE_TASK", "CREATE_TASK_IMPORT", "UPDATE_TASK", "DELETE_TASK", "CREATE_CLIENT", "CREATE_CLIENT_IMPORT", "CREATE_CLIENT_QUICKBOOKS", "UPDATE_CLIENT", "DELETE_CLIENT", "CREATE_TAG", "CREATE_TAG_IMPORT", "UPDATE_TAG", "DELETE_TAG", "CREATE_EXPENSE", "CREATE_EXPENSE_FOR_OTHER", "RESTORE_EXPENSE", "RESTORE_EXPENSE_FOR_OTHER", "UPDATE_EXPENSE", "UPDATE_EXPENSE_FOR_OTHER", "DELETE_EXPENSE", "DELETE_EXPENSE_FOR_OTHER"]).annotate({ "description": "Represents an audit log action type." })), "content": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the current value of the modified entity" })), "previousContent": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the previous value of the modified entity." })), "timestamp": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a timestamp of when the audit log entry was created." })), "userEmail": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the email address of the user." })), "userId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a user identifier across the system." })), "userName": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the name of the user." })), "workspaceId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a workspace identifier across the system." })) }).annotate({ "identifier": "AuditLogDtoV1" })

export type PageableV1ListAuditLogDtoV1 = { readonly "response"?: globalThis.ReadonlyArray<AuditLogDtoV1> }

export const PageableV1ListAuditLogDtoV1 = Schema.Struct({ "response": Schema.optionalKey(Schema.Array(AuditLogDtoV1)) }).annotate({ "identifier": "PageableV1ListAuditLogDtoV1" })

export type UploadImageRequestFormData = { readonly "file": __ClientMultipartFile }

export const UploadImageRequestFormData = Schema.Struct({ "file": __ClientMultipartFile })

export type UploadImage200 = UploadFileResponseV1

export const UploadImage200 = UploadFileResponseV1

export type GetLoggedUserParams = { readonly "include-memberships"?: boolean }

export const GetLoggedUserParams = Schema.Struct({ "include-memberships": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, memberships will be included." })) })

export type GetLoggedUser200 = UserDtoV1

export const GetLoggedUser200 = UserDtoV1

export type GetWorkspacesOfUserParams = { readonly "roles"?: "WORKSPACE_ADMIN" | "OWNER" | "TEAM_MANAGER" | "PROJECT_MANAGER" }

export const GetWorkspacesOfUserParams = Schema.Struct({ "roles": Schema.optionalKey(Schema.Literals(["WORKSPACE_ADMIN", "OWNER", "TEAM_MANAGER", "PROJECT_MANAGER"])) })

export type GetWorkspacesOfUser200 = globalThis.ReadonlyArray<WorkspaceDtoV1>

export const GetWorkspacesOfUser200 = Schema.Array(WorkspaceDtoV1)

export type CreateWorkspaceRequestJson = CreateWorkspaceRequestV1

export const CreateWorkspaceRequestJson = CreateWorkspaceRequestV1

export type CreateWorkspace201 = WorkspaceDtoV1

export const CreateWorkspace201 = WorkspaceDtoV1

export type GetWorkspaceOfUserPathParams = { readonly "workspaceId": string }

export const GetWorkspaceOfUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetWorkspaceOfUser200 = WorkspaceDtoV1

export const GetWorkspaceOfUser200 = WorkspaceDtoV1

export type GetAddonWebhooksPathParams = { readonly "workspaceId": string, readonly "addonId": string }

export const GetAddonWebhooksPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "addonId": Schema.String.annotate({ "description": "Represents an addon identifier across the system." }) })

export type GetAddonWebhooks200 = WebhooksDtoV1

export const GetAddonWebhooks200 = WebhooksDtoV1

export type GetApprovalRequestsParams = { readonly "status"?: "PENDING" | "APPROVED" | "WITHDRAWN_APPROVAL", readonly "sort-column"?: "ID" | "USER_ID" | "START" | "UPDATED_AT", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number, readonly "types"?: globalThis.ReadonlyArray<"TIMESHEET_AND_EXPENSE" | "TIMESHEET" | "EXPENSE"> }

export const GetApprovalRequestsParams = Schema.Struct({ "status": Schema.optionalKey(Schema.Literals(["PENDING", "APPROVED", "WITHDRAWN_APPROVAL"])), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "USER_ID", "START", "UPDATED_AT"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "types": Schema.optionalKey(Schema.Array(Schema.Literals(["TIMESHEET_AND_EXPENSE", "TIMESHEET", "EXPENSE"])).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) })

export type GetApprovalRequestsPathParams = { readonly "workspaceId": string }

export const GetApprovalRequestsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type GetApprovalRequests200 = globalThis.ReadonlyArray<ApprovalDetailsDtoV1>

export const GetApprovalRequests200 = Schema.Array(ApprovalDetailsDtoV1)

export type CreateApprrovalRequestParams = { readonly "timeViewMode"?: string }

export const CreateApprrovalRequestParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type CreateApprrovalRequestPathParams = { readonly "workspaceId": string }

export const CreateApprrovalRequestPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type CreateApprrovalRequestRequestJson = CreateApprovalRequest

export const CreateApprrovalRequestRequestJson = CreateApprovalRequest

export type CreateApprrovalRequest201 = ApprovalRequestDtoV1

export const CreateApprrovalRequest201 = ApprovalRequestDtoV1

export type ResubmitApprovalRequestParams = { readonly "timeViewMode"?: string }

export const ResubmitApprovalRequestParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type ResubmitApprovalRequestPathParams = { readonly "workspaceId": string }

export const ResubmitApprovalRequestPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type ResubmitApprovalRequestRequestJson = CreateApprovalRequest

export const ResubmitApprovalRequestRequestJson = CreateApprovalRequest

export type CreateApprovalForOtherDeprecatedParams = { readonly "timeViewMode"?: string }

export const CreateApprovalForOtherDeprecatedParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type CreateApprovalForOtherDeprecatedPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const CreateApprovalForOtherDeprecatedPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }) })

export type CreateApprovalForOtherDeprecatedRequestJson = CreateApprovalRequest

export const CreateApprovalForOtherDeprecatedRequestJson = CreateApprovalRequest

export type CreateApprovalForOtherDeprecated201 = ApprovalRequestDtoV1

export const CreateApprovalForOtherDeprecated201 = ApprovalRequestDtoV1

export type ResubmitApprovalRequestForOtherParams = { readonly "timeViewMode"?: string }

export const ResubmitApprovalRequestForOtherParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type ResubmitApprovalRequestForOtherPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const ResubmitApprovalRequestForOtherPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }) })

export type ResubmitApprovalRequestForOtherRequestJson = CreateApprovalRequest

export const ResubmitApprovalRequestForOtherRequestJson = CreateApprovalRequest

export type CreateApprovalForOtherWithTypeParams = { readonly "timeViewMode"?: string }

export const CreateApprovalForOtherWithTypeParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type CreateApprovalForOtherWithTypePathParams = { readonly "workspaceId": string, readonly "userId": string, readonly "type": "TIMESHEET_AND_EXPENSE" | "TIMESHEET" | "EXPENSE" }

export const CreateApprovalForOtherWithTypePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "type": Schema.Literals(["TIMESHEET_AND_EXPENSE", "TIMESHEET", "EXPENSE"]) })

export type CreateApprovalForOtherWithTypeRequestJson = CreateApprovalRequestNoType

export const CreateApprovalForOtherWithTypeRequestJson = CreateApprovalRequestNoType

export type CreateApprovalForOtherWithType201 = ApprovalRequestDtoV1

export const CreateApprovalForOtherWithType201 = ApprovalRequestDtoV1

export type UpdateApprovalStatusPathParams = { readonly "workspaceId": string, readonly "approvalRequestId": string }

export const UpdateApprovalStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "approvalRequestId": Schema.String.annotate({ "description": "Represents an approval request identifier across the system." }) })

export type UpdateApprovalStatusRequestJson = UpdateApprovalRequest

export const UpdateApprovalStatusRequestJson = UpdateApprovalRequest

export type UpdateApprovalStatus200 = ApprovalRequestDtoV1

export const UpdateApprovalStatus200 = ApprovalRequestDtoV1

export type CreateApprrovalRequest1Params = { readonly "timeViewMode"?: string }

export const CreateApprrovalRequest1Params = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type CreateApprrovalRequest1PathParams = { readonly "workspaceId": string, readonly "type": "TIMESHEET" | "EXPENSE" }

export const CreateApprrovalRequest1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "type": Schema.Literals(["TIMESHEET", "EXPENSE"]) })

export type CreateApprrovalRequest1RequestJson = CreateApprovalRequestNoType

export const CreateApprrovalRequest1RequestJson = CreateApprovalRequestNoType

export type CreateApprrovalRequest1201 = ApprovalRequestDtoV1

export const CreateApprrovalRequest1201 = ApprovalRequestDtoV1

export type GetClientsParams = { readonly "name"?: string, readonly "sort-column"?: string, readonly "sort-order"?: string, readonly "page"?: number, readonly "page-size"?: number, readonly "archived"?: string }

export const GetClientsParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "Filters client results that matches with the string provided in their client name." })), "sort-column": Schema.optionalKey(Schema.String.annotate({ "description": "Column name that will be used as criteria for sorting results." })), "sort-order": Schema.optionalKey(Schema.String), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "archived": Schema.optionalKey(Schema.String) })

export type GetClientsPathParams = { readonly "workspaceId": string }

export const GetClientsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetClients200 = globalThis.ReadonlyArray<ClientWithCurrencyDtoV1>

export const GetClients200 = Schema.Array(ClientWithCurrencyDtoV1)

export type CreateClientPathParams = { readonly "workspaceId": string }

export const CreateClientPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateClientRequestJson = CreateClientRequestV1

export const CreateClientRequestJson = CreateClientRequestV1

export type CreateClient201 = ClientWithCurrencyDtoV1

export const CreateClient201 = ClientWithCurrencyDtoV1

export type GetClientPathParams = { readonly "workspaceId": string, readonly "id": string }

export const GetClientPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a client identifier across the system." }) })

export type GetClient200 = ClientWithCurrencyDtoV1

export const GetClient200 = ClientWithCurrencyDtoV1

export type UpdateClientParams = { readonly "archive-projects"?: boolean, readonly "mark-tasks-as-done"?: boolean }

export const UpdateClientParams = Schema.Struct({ "archive-projects": Schema.optionalKey(Schema.Boolean), "mark-tasks-as-done": Schema.optionalKey(Schema.Boolean) })

export type UpdateClientPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdateClientPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a client identifier across the system." }) })

export type UpdateClientRequestJson = UpdateClientRequestV1

export const UpdateClientRequestJson = UpdateClientRequestV1

export type UpdateClient200 = ClientDtoV1

export const UpdateClient200 = ClientDtoV1

export type DeleteClientPathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeleteClientPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a client identifier across the system." }) })

export type DeleteClient200 = ClientDtoV1

export const DeleteClient200 = ClientDtoV1

export type SetWorkspaceCostRatePathParams = { readonly "workspaceId": string }

export const SetWorkspaceCostRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type SetWorkspaceCostRateRequestJson = CostRateRequestV1

export const SetWorkspaceCostRateRequestJson = CostRateRequestV1

export type SetWorkspaceCostRate200 = WorkspaceDtoV1

export const SetWorkspaceCostRate200 = WorkspaceDtoV1

export type OfWorkspaceParams = { readonly "name"?: string, readonly "status"?: "INACTIVE" | "VISIBLE" | "INVISIBLE", readonly "entity-type"?: string }

export const OfWorkspaceParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of custom fields that contain the provided string in their name." })), "status": Schema.optionalKey(Schema.Literals(["INACTIVE", "VISIBLE", "INVISIBLE"])), "entity-type": Schema.optionalKey(Schema.String) })

export type OfWorkspacePathParams = { readonly "workspaceId": string }

export const OfWorkspacePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type OfWorkspace200 = globalThis.ReadonlyArray<CustomFieldDtoV1>

export const OfWorkspace200 = Schema.Array(CustomFieldDtoV1)

export type CreatePathParams = { readonly "workspaceId": string }

export const CreatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type CreateRequestJson = CustomFieldRequestV1

export const CreateRequestJson = CustomFieldRequestV1

export type EditCustomFieldPathParams = { readonly "workspaceId": string, readonly "customFieldId": string }

export const EditCustomFieldPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "customFieldId": Schema.String.annotate({ "description": "Represents a custom field identifier across the system." }) })

export type EditCustomFieldRequestJson = UpdateCustomFieldRequestV1

export const EditCustomFieldRequestJson = UpdateCustomFieldRequestV1

export type EditCustomField200 = CustomFieldDtoV1

export const EditCustomField200 = CustomFieldDtoV1

export type DeletePathParams = { readonly "workspaceId": string, readonly "customFieldId": string }

export const DeletePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "customFieldId": Schema.String.annotate({ "description": "Represents custom field identifier across the system." }) })

export type GetCreatedEntityInfoParams = { readonly "type": globalThis.ReadonlyArray<string>, readonly "start"?: string, readonly "end"?: string, readonly "page"?: string, readonly "limit"?: string }

export const GetCreatedEntityInfoParams = Schema.Struct({ "type": Schema.Array(Schema.String.annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." })).annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." }), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the start date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no start date is provided, the application will set a default start date that matches the end date to create a date range of 30 days. If the end date is not specified either, the default behavior will apply from the current date." })), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the end date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no end date is provided, the application will set a default end date that matches the start date to create a date range of 30 days." })), "page": Schema.optionalKey(Schema.String), "limit": Schema.optionalKey(Schema.String) })

export type GetCreatedEntityInfoPathParams = { readonly "workspaceId": string }

export const GetCreatedEntityInfoPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type GetCreatedEntityInfo200 = string

export const GetCreatedEntityInfo200 = Schema.String

export type GetDeletedEntityInfoParams = { readonly "type": globalThis.ReadonlyArray<string>, readonly "start"?: string, readonly "end"?: string, readonly "page"?: string, readonly "limit"?: string }

export const GetDeletedEntityInfoParams = Schema.Struct({ "type": Schema.Array(Schema.String.annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." })).annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." }), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the start date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no start date is provided, the application will set a default start date that matches the end date to create a date range of 30 days. If the end date is not specified either, the default behavior will apply from the current date." })), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the end date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no end date is provided, the application will set a default end date that matches the start date to create a date range of 30 days." })), "page": Schema.optionalKey(Schema.String), "limit": Schema.optionalKey(Schema.String) })

export type GetDeletedEntityInfoPathParams = { readonly "workspaceId": string }

export const GetDeletedEntityInfoPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system (Experimental) " }) })

export type GetDeletedEntityInfo200 = PageableCollectionLogBinDocumentDto

export const GetDeletedEntityInfo200 = PageableCollectionLogBinDocumentDto

export type GetUpdatedEntityInfoParams = { readonly "type": globalThis.ReadonlyArray<string>, readonly "start"?: string, readonly "end"?: string, readonly "page"?: string, readonly "limit"?: string }

export const GetUpdatedEntityInfoParams = Schema.Struct({ "type": Schema.Array(Schema.String.annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." })).annotate({ "description": "Specifies the type of document to be retrieved. Expected values are ${changetracker.update.documentation.description}.This parameter can accept multiple values, and at least one option must be provided. Based on the input, the application will return results corresponding to the selected document types." }), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the start date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no start date is provided, the application will set a default start date that matches the end date to create a date range of 30 days. If the end date is not specified either, the default behavior will apply from the current date." })), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the end date in yyyy-MM-ddThh:mm:ssZ format. This parameter is optional; if no end date is provided, the application will set a default end date that matches the start date to create a date range of 30 days." })), "page": Schema.optionalKey(Schema.String), "limit": Schema.optionalKey(Schema.String) })

export type GetUpdatedEntityInfoPathParams = { readonly "workspaceId": string }

export const GetUpdatedEntityInfoPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type GetUpdatedEntityInfo200 = string

export const GetUpdatedEntityInfo200 = Schema.String

export type GetExpensesParams = { readonly "page"?: number, readonly "page-size"?: number, readonly "user-id"?: string }

export const GetExpensesParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "user-id": Schema.optionalKey(Schema.String) })

export type GetExpensesPathParams = { readonly "workspaceId": string }

export const GetExpensesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetExpenses200 = ExpensesAndTotalsDtoV1

export const GetExpenses200 = ExpensesAndTotalsDtoV1

export type CreateExpensePathParams = { readonly "workspaceId": string }

export const CreateExpensePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateExpenseRequestFormData = CreateExpenseV1RequestMultipart

export const CreateExpenseRequestFormData = CreateExpenseV1RequestMultipart

export type CreateExpense201 = ExpenseDtoV1

export const CreateExpense201 = ExpenseDtoV1

export type GetCategoriesParams = { readonly "sort-column"?: "NAME", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number, readonly "archived"?: boolean, readonly "name"?: string }

export const GetCategoriesParams = Schema.Struct({ "sort-column": Schema.optionalKey(Schema.Literal("NAME")), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to filter results based on whether category is archived or not." })), "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of expense categories that matches the provided string in their name." })) })

export type GetCategoriesPathParams = { readonly "workspaceId": string }

export const GetCategoriesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetCategories200 = ExpenseCategoriesWithCountDtoV1

export const GetCategories200 = ExpenseCategoriesWithCountDtoV1

export type CreateExpenseCategoryPathParams = { readonly "workspaceId": string }

export const CreateExpenseCategoryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateExpenseCategoryRequestJson = ExpenseCategoryV1Request

export const CreateExpenseCategoryRequestJson = ExpenseCategoryV1Request

export type CreateExpenseCategory201 = ExpenseCategoryDtoV1

export const CreateExpenseCategory201 = ExpenseCategoryDtoV1

export type UpdateCategoryPathParams = { readonly "workspaceId": string, readonly "categoryId": string }

export const UpdateCategoryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }) })

export type UpdateCategoryRequestJson = ExpenseCategoryV1Request

export const UpdateCategoryRequestJson = ExpenseCategoryV1Request

export type UpdateCategory200 = ExpenseCategoryDtoV1

export const UpdateCategory200 = ExpenseCategoryDtoV1

export type DeleteCategoryPathParams = { readonly "workspaceId": string, readonly "categoryId": string }

export const DeleteCategoryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }) })

export type UpdateExpenseCategoryStatusPathParams = { readonly "workspaceId": string, readonly "categoryId": string }

export const UpdateExpenseCategoryStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }) })

export type UpdateExpenseCategoryStatusRequestJson = ExpenseCategoryArchiveV1Request

export const UpdateExpenseCategoryStatusRequestJson = ExpenseCategoryArchiveV1Request

export type UpdateExpenseCategoryStatus200 = ExpenseCategoryDtoV1

export const UpdateExpenseCategoryStatus200 = ExpenseCategoryDtoV1

export type GetExpensePathParams = { readonly "workspaceId": string, readonly "expenseId": string }

export const GetExpensePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "expenseId": Schema.String.annotate({ "description": "Represents an expense identifier across the system." }) })

export type GetExpense200 = ExpenseDtoV1

export const GetExpense200 = ExpenseDtoV1

export type UpdateExpensePathParams = { readonly "workspaceId": string, readonly "expenseId": string }

export const UpdateExpensePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "expenseId": Schema.String.annotate({ "description": "Represents an expense identifier across the system." }) })

export type UpdateExpenseRequestFormData = UpdateExpenseV1RequestMultipart

export const UpdateExpenseRequestFormData = UpdateExpenseV1RequestMultipart

export type UpdateExpense200 = ExpenseDtoV1

export const UpdateExpense200 = ExpenseDtoV1

export type DeleteExpensePathParams = { readonly "workspaceId": string, readonly "expenseId": string }

export const DeleteExpensePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "expenseId": Schema.String.annotate({ "description": "Represents an expense identifier across the system." }) })

export type DownloadFilePathParams = { readonly "workspaceId": string, readonly "expenseId": string, readonly "fileId": string }

export const DownloadFilePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "expenseId": Schema.String.annotate({ "description": "Represents an expense identifier across the system." }), "fileId": Schema.String.annotate({ "description": "Represents a file identifier across the system." }) })

export type GetHolidaysParams = { readonly "assigned-to"?: string }

export const GetHolidaysParams = Schema.Struct({ "assigned-to": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of holidays assigned to user." })) })

export type GetHolidaysPathParams = { readonly "workspaceId": string }

export const GetHolidaysPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetHolidays200 = globalThis.ReadonlyArray<HolidayDtoV1>

export const GetHolidays200 = Schema.Array(HolidayDtoV1)

export type CreateHolidayPathParams = { readonly "workspaceId": string }

export const CreateHolidayPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateHolidayRequestJson = CreateHolidayRequestV1

export const CreateHolidayRequestJson = CreateHolidayRequestV1

export type CreateHoliday200 = HolidayDtoV1

export const CreateHoliday200 = HolidayDtoV1

export type GetHolidaysInPeriodParams = { readonly "assigned-to": string, readonly "start": string, readonly "end": string }

export const GetHolidaysInPeriodParams = Schema.Struct({ "assigned-to": Schema.String.annotate({ "description": "Filter list of holidays assigned to user." }), "start": Schema.String.annotate({ "description": "Filter list of holidays starting from start date. Expected date format yyyy-MM-ddThh:mm:ssZ" }), "end": Schema.String.annotate({ "description": "Filter list of holidays ending by end date. Expected date format yyyy-MM-ddThh:mm:ssZ" }) })

export type GetHolidaysInPeriodPathParams = { readonly "workspaceId": string }

export const GetHolidaysInPeriodPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetHolidaysInPeriod200 = globalThis.ReadonlyArray<HolidayDtoV1>

export const GetHolidaysInPeriod200 = Schema.Array(HolidayDtoV1)

export type UpdateHolidayPathParams = { readonly "workspaceId": string, readonly "holidayId": string }

export const UpdateHolidayPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "holidayId": Schema.String.annotate({ "description": "Represents a holiday identifier across the system." }) })

export type UpdateHolidayRequestJson = UpdateHolidayRequestV1

export const UpdateHolidayRequestJson = UpdateHolidayRequestV1

export type UpdateHoliday200 = HolidayDtoV1

export const UpdateHoliday200 = HolidayDtoV1

export type DeleteHolidayPathParams = { readonly "workspaceId": string, readonly "holidayId": string }

export const DeleteHolidayPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "holidayId": Schema.String.annotate({ "description": "Represents a holiday identifier across the system." }) })

export type DeleteHoliday200 = HolidayDto

export const DeleteHoliday200 = HolidayDto

export type SetWorkspaceHourlyRatePathParams = { readonly "workspaceId": string }

export const SetWorkspaceHourlyRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type SetWorkspaceHourlyRateRequestJson = RateWithCurrencyRequestV1

export const SetWorkspaceHourlyRateRequestJson = RateWithCurrencyRequestV1

export type SetWorkspaceHourlyRate200 = WorkspaceDtoV1

export const SetWorkspaceHourlyRate200 = WorkspaceDtoV1

export type GetInvoicesParams = { readonly "page"?: number, readonly "page-size"?: number, readonly "statuses"?: "UNSENT" | "SENT" | "PAID" | "PARTIALLY_PAID" | "VOID" | "OVERDUE", readonly "sort-column"?: "ID" | "CLIENT" | "DUE_ON" | "ISSUE_DATE" | "AMOUNT" | "BALANCE", readonly "sort-order"?: "ASCENDING" | "DESCENDING" }

export const GetInvoicesParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "statuses": Schema.optionalKey(Schema.Literals(["UNSENT", "SENT", "PAID", "PARTIALLY_PAID", "VOID", "OVERDUE"])), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "CLIENT", "DUE_ON", "ISSUE_DATE", "AMOUNT", "BALANCE"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])) })

export type GetInvoicesPathParams = { readonly "workspaceId": string }

export const GetInvoicesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetInvoices200 = InvoicesListDtoV1

export const GetInvoices200 = InvoicesListDtoV1

export type CreateInvoicePathParams = { readonly "workspaceId": string }

export const CreateInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateInvoiceRequestJson = CreateInvoiceRequest

export const CreateInvoiceRequestJson = CreateInvoiceRequest

export type CreateInvoice201 = CreateInvoiceDtoV1

export const CreateInvoice201 = CreateInvoiceDtoV1

export type GetInvoicesInfoPathParams = { readonly "workspaceId": string }

export const GetInvoicesInfoPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetInvoicesInfoRequestJson = InvoiceFilterRequestV1

export const GetInvoicesInfoRequestJson = InvoiceFilterRequestV1

export type GetInvoicesInfo200 = InvoiceInfoResponseDtoV1

export const GetInvoicesInfo200 = InvoiceInfoResponseDtoV1

export type GetInvoiceSettingsPathParams = { readonly "workspaceId": string }

export const GetInvoiceSettingsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetInvoiceSettings200 = InvoiceSettingsDtoV1

export const GetInvoiceSettings200 = InvoiceSettingsDtoV1

export type UpdateInvoiceSettingsPathParams = { readonly "workspaceId": string }

export const UpdateInvoiceSettingsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type UpdateInvoiceSettingsRequestJson = UpdateInvoiceSettingsRequestV1

export const UpdateInvoiceSettingsRequestJson = UpdateInvoiceSettingsRequestV1

export type GetInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const GetInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type GetInvoice200 = InvoiceOverviewDtoV1

export const GetInvoice200 = InvoiceOverviewDtoV1

export type UpdateInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const UpdateInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type UpdateInvoiceRequestJson = UpdateInvoiceRequestV1

export const UpdateInvoiceRequestJson = UpdateInvoiceRequestV1

export type UpdateInvoice200 = InvoiceOverviewDtoV1

export const UpdateInvoice200 = InvoiceOverviewDtoV1

export type DeleteInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const DeleteInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type DuplicateInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const DuplicateInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type DuplicateInvoice201 = InvoiceOverviewDtoV1

export const DuplicateInvoice201 = InvoiceOverviewDtoV1

export type ExportInvoiceParams = { readonly "userLocale": string }

export const ExportInvoiceParams = Schema.Struct({ "userLocale": Schema.String.annotate({ "description": "Represents a locale." }) })

export type ExportInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const ExportInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type AddInvoiceItemPathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const AddInvoiceItemPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type AddInvoiceItemRequestJson = CreateInvoiceItemRequestV1

export const AddInvoiceItemRequestJson = CreateInvoiceItemRequestV1

export type AddInvoiceItem200 = InvoiceOverviewDtoV1

export const AddInvoiceItem200 = InvoiceOverviewDtoV1

export type ImportTimeEntriesAndExpensesPathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const ImportTimeEntriesAndExpensesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type ImportTimeEntriesAndExpensesRequestJson = ImportTimeEntriesAndExpensesRequestV1

export const ImportTimeEntriesAndExpensesRequestJson = ImportTimeEntriesAndExpensesRequestV1

export type ImportTimeEntriesAndExpenses200 = InvoiceOverviewDtoV1

export const ImportTimeEntriesAndExpenses200 = InvoiceOverviewDtoV1

export type RemoveInvoiceItemPathParams = { readonly "workspaceId": string, readonly "invoiceId": string, readonly "order": number }

export const RemoveInvoiceItemPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }), "order": Schema.Number.annotate({ "description": "Represents an invoice item order.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })) })

export type RemoveInvoiceItem200 = InvoiceOverviewDtoV1

export const RemoveInvoiceItem200 = InvoiceOverviewDtoV1

export type GetPaymentsForInvoiceParams = { readonly "page"?: number, readonly "page-size"?: number }

export const GetPaymentsForInvoiceParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type GetPaymentsForInvoicePathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const GetPaymentsForInvoicePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type GetPaymentsForInvoice200 = globalThis.ReadonlyArray<InvoicePaymentDtoV1>

export const GetPaymentsForInvoice200 = Schema.Array(InvoicePaymentDtoV1)

export type CreateInvoicePaymentPathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const CreateInvoicePaymentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type CreateInvoicePaymentRequestJson = CreateInvoicePaymentRequest

export const CreateInvoicePaymentRequestJson = CreateInvoicePaymentRequest

export type CreateInvoicePayment201 = InvoiceOverviewDtoV1

export const CreateInvoicePayment201 = InvoiceOverviewDtoV1

export type DeletePaymentByIdPathParams = { readonly "workspaceId": string, readonly "invoiceId": string, readonly "paymentId": string }

export const DeletePaymentByIdPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }), "paymentId": Schema.String.annotate({ "description": "Represents a payment identifier across the system." }) })

export type DeletePaymentById200 = InvoiceOverviewDtoV1

export const DeletePaymentById200 = InvoiceOverviewDtoV1

export type ChangeInvoiceStatusPathParams = { readonly "workspaceId": string, readonly "invoiceId": string }

export const ChangeInvoiceStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "invoiceId": Schema.String.annotate({ "description": "Represents an invoice identifier across the system." }) })

export type ChangeInvoiceStatusRequestJson = ChangeInvoiceStatusRequestV1

export const ChangeInvoiceStatusRequestJson = ChangeInvoiceStatusRequestV1

export type AddLimitedUsersPathParams = { readonly "workspaceId": string }

export const AddLimitedUsersPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type AddLimitedUsersRequestJson = AddLimitedUsersRequest

export const AddLimitedUsersRequestJson = AddLimitedUsersRequest

export type GetMemberProfilePathParams = { readonly "workspaceId": string, readonly "userId": string }

export const GetMemberProfilePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type GetMemberProfile200 = MemberProfileDtoV1

export const GetMemberProfile200 = MemberProfileDtoV1

export type UpdateMemberProfileWithAdditionalDataPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const UpdateMemberProfileWithAdditionalDataPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type UpdateMemberProfileWithAdditionalDataRequestJson = MemberProfileFullRequestV1

export const UpdateMemberProfileWithAdditionalDataRequestJson = MemberProfileFullRequestV1

export type UpdateMemberProfileWithAdditionalData200 = MemberProfileDtoV1

export const UpdateMemberProfileWithAdditionalData200 = MemberProfileDtoV1

export type GetProjectsParams = { readonly "name"?: string, readonly "strict-name-search"?: boolean, readonly "archived"?: boolean, readonly "billable"?: boolean, readonly "clients"?: globalThis.ReadonlyArray<string>, readonly "contains-client"?: boolean, readonly "client-status"?: "ACTIVE" | "ARCHIVED" | "ALL", readonly "users"?: globalThis.ReadonlyArray<string>, readonly "contains-user"?: boolean, readonly "user-status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "is-template"?: boolean, readonly "sort-column"?: "ID" | "NAME" | "CLIENT_NAME" | "DURATION" | "BUDGET" | "PROGRESS", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "hydrated"?: boolean, readonly "page"?: number, readonly "page-size"?: number, readonly "access"?: "PUBLIC" | "PRIVATE", readonly "expense-limit"?: number, readonly "expense-date"?: string, readonly "userGroups"?: globalThis.ReadonlyArray<string>, readonly "contains-group"?: boolean }

export const GetProjectsParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of projects that contains the provided string in the project name." })), "strict-name-search": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to toggle on/off strict search mode. When set to true, search by name will only return projects whose name exactly matches the string value given for the 'name' parameter. When set to false, results will also include projects whose name contain the string value, but could be longer than the string value itself. For example, if there is a project with the name 'applications', and the search value is 'app', setting strict-name-search to true will not return that project in the results, whereas setting it to false will." })), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If provided and set to true, you'll only get archived projects. If omitted, you'll get both archived and non-archived projects." })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If provided and set to true, you'll only get billable projects. If omitted, you'll get both billable and non-billable projects." })), "clients": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of projects that contain clients which match any of the provided ids." })).annotate({ "description": "If provided, you'll get a filtered list of projects that contain clients which match any of the provided ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "contains-client": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, you'll get a filtered list of projects that contain clients which match the provided id(s) in 'clients' field. If set to false, you'll get a filtered list of projects which do NOT contain clients that match the provided id(s) in 'clients' field." })), "client-status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"])), "users": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of projects that contain users which match any of the provided ids." })).annotate({ "description": "If provided, you'll get a filtered list of projects that contain users which match any of the provided ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "contains-user": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, you'll get a filtered list of projects that contain users which match the provided id(s) in 'users' field. If set to false, you'll get a filtered list of projects which do NOT contain users which match the provided id(s) in 'users' field." })), "user-status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"])), "is-template": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Filters projects based on whether they are used as a template or not." })), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "NAME", "CLIENT_NAME", "DURATION", "BUDGET", "PROGRESS"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, results will contain additional information about the project." })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "access": Schema.optionalKey(Schema.Literals(["PUBLIC", "PRIVATE"])), "expense-limit": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the maximum number of expenses to fetch.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "expense-date": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you will get expenses dated before the provided value in yyyy-MM-dd format." })), "userGroups": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of projects that contain groups which match any of the provided ids." })).annotate({ "description": "If provided, you'll get a filtered list of projects that contain groups which match any of the provided ids." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "contains-group": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, you'll get a filtered list of projects that contain groups which match the provided id(s) in 'userGroups' field. If set to false, you'll get a filtered list of projects which do NOT contain groups which match the provided id(s) in 'userGroups' field." })) })

export type GetProjectsPathParams = { readonly "workspaceId": string }

export const GetProjectsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetProjects200 = globalThis.ReadonlyArray<ProjectDtoV1>

export const GetProjects200 = Schema.Array(ProjectDtoV1)

export type CreateNewProjectPathParams = { readonly "workspaceId": string }

export const CreateNewProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateNewProjectRequestJson = ProjectRequest

export const CreateNewProjectRequestJson = ProjectRequest

export type CreateNewProject201 = ProjectDtoImplV1

export const CreateNewProject201 = ProjectDtoImplV1

export type CreateProjectFromTemplatePathParams = { readonly "workspaceId": string }

export const CreateProjectFromTemplatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateProjectFromTemplateRequestJson = CreateProjectFromTemplateV1

export const CreateProjectFromTemplateRequestJson = CreateProjectFromTemplateV1

export type CreateProjectFromTemplate200 = ProjectDtoImplV1

export const CreateProjectFromTemplate200 = ProjectDtoImplV1

export type GetProjectParams = { readonly "hydrated"?: boolean, readonly "custom-field-entity-type"?: string, readonly "expense-limit"?: number, readonly "expense-date"?: string }

export const GetProjectParams = Schema.Struct({ "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, results will contain additional information about the project" })), "custom-field-entity-type": Schema.optionalKey(Schema.String), "expense-limit": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents the maximum number of expenses to fetch.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "expense-date": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you will get expenses dated before the provided value in yyyy-MM-dd format." })) })

export type GetProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const GetProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type GetProject200 = ProjectDtoV1

export const GetProject200 = ProjectDtoV1

export type UpdateProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const UpdateProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type UpdateProjectRequestJson = UpdateProjectRequest

export const UpdateProjectRequestJson = UpdateProjectRequest

export type UpdateProject200 = ProjectDtoImplV1

export const UpdateProject200 = ProjectDtoImplV1

export type DeleteProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const DeleteProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type DeleteProject200 = ProjectDtoImplV1

export const DeleteProject200 = ProjectDtoImplV1

export type GetCustomFieldsOfProjectParams = { readonly "status"?: "INACTIVE" | "VISIBLE" | "INVISIBLE", readonly "entity-type"?: string }

export const GetCustomFieldsOfProjectParams = Schema.Struct({ "status": Schema.optionalKey(Schema.Literals(["INACTIVE", "VISIBLE", "INVISIBLE"])), "entity-type": Schema.optionalKey(Schema.String) })

export type GetCustomFieldsOfProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const GetCustomFieldsOfProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type GetCustomFieldsOfProject200 = globalThis.ReadonlyArray<CustomFieldDtoV1>

export const GetCustomFieldsOfProject200 = Schema.Array(CustomFieldDtoV1)

export type RemoveDefaultValueOfProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "customFieldId": string }

export const RemoveDefaultValueOfProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "customFieldId": Schema.String.annotate({ "description": "Represents a custom field identifier across the system." }) })

export type RemoveDefaultValueOfProject200 = CustomFieldDtoV1

export const RemoveDefaultValueOfProject200 = CustomFieldDtoV1

export type EditProjectCustomFieldDefaultValuePathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "customFieldId": string }

export const EditProjectCustomFieldDefaultValuePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "customFieldId": Schema.String.annotate({ "description": "Represents a custom field identifier across the system." }) })

export type EditProjectCustomFieldDefaultValueRequestJson = CustomFieldProjectDefaultValuesRequest

export const EditProjectCustomFieldDefaultValueRequestJson = CustomFieldProjectDefaultValuesRequest

export type EditProjectCustomFieldDefaultValue200 = CustomFieldDtoV1

export const EditProjectCustomFieldDefaultValue200 = CustomFieldDtoV1

export type UpdateEstimatePathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const UpdateEstimatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type UpdateEstimateRequestJson = ProjectEstimateRequest

export const UpdateEstimateRequestJson = ProjectEstimateRequest

export type UpdateEstimate200 = ProjectDtoImplV1

export const UpdateEstimate200 = ProjectDtoImplV1

export type AddUsersToProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const AddUsersToProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type AddUsersToProjectRequestJson = AddUsersToProjectRequestV1

export const AddUsersToProjectRequestJson = AddUsersToProjectRequestV1

export type UpdateMembershipsPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const UpdateMembershipsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type UpdateMembershipsRequestJson = UpdateProjectMembershipsRequest

export const UpdateMembershipsRequestJson = UpdateProjectMembershipsRequest

export type UpdateMemberships200 = ProjectDtoImplV1

export const UpdateMemberships200 = ProjectDtoImplV1

export type GetTasksParams = { readonly "name"?: string, readonly "strict-name-search"?: boolean, readonly "is-active"?: boolean, readonly "page"?: number, readonly "page-size"?: number, readonly "sort-column"?: "ID" | "NAME", readonly "sort-order"?: "ASCENDING" | "DESCENDING" }

export const GetTasksParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of tasks that matches the provided string in their name." })), "strict-name-search": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to toggle on/off strict search mode. When set to true, search by name only will return tasks whose name exactly matches the string value given for the 'name' parameter. When set to false, results will also include tasks whose name contain the string value, but could be longer than the string value itself. For example, if there is a task with the name 'applications', and the search value is 'app', setting strict-name-search to true will not return that task in the results, whereas setting it to false will." })), "is-active": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Filters search results whether task is active or not." })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "NAME"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])) })

export type GetTasksPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const GetTasksPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type GetTasks200 = globalThis.ReadonlyArray<TaskDtoV1>

export const GetTasks200 = Schema.Array(TaskDtoV1)

export type CreateTaskParams = { readonly "contains-assignee"?: boolean }

export const CreateTaskParams = Schema.Struct({ "contains-assignee": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether task will have assignee or none." })) })

export type CreateTaskPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const CreateTaskPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type CreateTaskRequestJson = TaskRequestV1

export const CreateTaskRequestJson = TaskRequestV1

export type CreateTask201 = TaskDtoV1

export const CreateTask201 = TaskDtoV1

export type SetTaskCostRatePathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "id": string }

export const SetTaskCostRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a task identifier across the system." }) })

export type SetTaskCostRateRequestJson = CostRateRequestV1

export const SetTaskCostRateRequestJson = CostRateRequestV1

export type SetTaskCostRate200 = TaskDtoV1

export const SetTaskCostRate200 = TaskDtoV1

export type SetTaskHourlyRatePathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "id": string }

export const SetTaskHourlyRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a task identifier across the system." }) })

export type SetTaskHourlyRateRequestJson = HourlyRateRequestV1

export const SetTaskHourlyRateRequestJson = HourlyRateRequestV1

export type SetTaskHourlyRate200 = TaskDtoV1

export const SetTaskHourlyRate200 = TaskDtoV1

export type GetTaskPathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "taskId": string }

export const GetTaskPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "taskId": Schema.String.annotate({ "description": "Represents a task identifier across the system." }) })

export type GetTask200 = TaskDtoV1

export const GetTask200 = TaskDtoV1

export type UpdateTaskParams = { readonly "contains-assignee"?: boolean, readonly "membership-status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL" }

export const UpdateTaskParams = Schema.Struct({ "contains-assignee": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether task will have assignee or none." })), "membership-status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"])) })

export type UpdateTaskPathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "taskId": string }

export const UpdateTaskPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "taskId": Schema.String.annotate({ "description": "Represents a task identifier across the system." }) })

export type UpdateTaskRequestJson = UpdateTaskRequest

export const UpdateTaskRequestJson = UpdateTaskRequest

export type UpdateTask200 = TaskDtoV1

export const UpdateTask200 = TaskDtoV1

export type DeleteTaskPathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "taskId": string }

export const DeleteTaskPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "taskId": Schema.String.annotate({ "description": "Represents a task identifier across the system." }) })

export type DeleteTask200 = TaskDtoV1

export const DeleteTask200 = TaskDtoV1

export type UpdateIsProjectTemplatePathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const UpdateIsProjectTemplatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type UpdateIsProjectTemplateRequestJson = PatchProjectTemplateRequest

export const UpdateIsProjectTemplateRequestJson = PatchProjectTemplateRequest

export type UpdateIsProjectTemplate200 = ProjectDtoImplV1

export const UpdateIsProjectTemplate200 = ProjectDtoImplV1

export type AddUsersCostRatePathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "userId": string }

export const AddUsersCostRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type AddUsersCostRateRequestJson = CostRateRequestV1

export const AddUsersCostRateRequestJson = CostRateRequestV1

export type AddUsersCostRate200 = ProjectDtoImplV1

export const AddUsersCostRate200 = ProjectDtoImplV1

export type AddUsersHourlyRatePathParams = { readonly "workspaceId": string, readonly "projectId": string, readonly "userId": string }

export const AddUsersHourlyRatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type AddUsersHourlyRateRequestJson = CostRateRequestV1

export const AddUsersHourlyRateRequestJson = CostRateRequestV1

export type AddUsersHourlyRate200 = ProjectDtoImplV1

export const AddUsersHourlyRate200 = ProjectDtoImplV1

export type GetAllAssignmentsParams = { readonly "name"?: string, readonly "start": string, readonly "end": string, readonly "sort-column"?: "PROJECT" | "USER" | "ID", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number }

export const GetAllAssignmentsParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, assignments will be filtered by name" })), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "end": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "sort-column": Schema.optionalKey(Schema.Literals(["PROJECT", "USER", "ID"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type GetAllAssignmentsPathParams = { readonly "workspaceId": string }

export const GetAllAssignmentsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetAllAssignments200 = globalThis.ReadonlyArray<AssignmentHydratedDtoV1>

export const GetAllAssignments200 = Schema.Array(AssignmentHydratedDtoV1)

export type GetProjectTotalsParams = { readonly "search"?: string, readonly "start": string, readonly "end": string, readonly "page"?: number, readonly "page-size"?: number }

export const GetProjectTotalsParams = Schema.Struct({ "search": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a term for searching projects and clients by name." })), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type GetProjectTotalsPathParams = { readonly "workspaceId": string }

export const GetProjectTotalsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetProjectTotals200 = globalThis.ReadonlyArray<SchedulingProjectsTotalsDtoV1>

export const GetProjectTotals200 = Schema.Array(SchedulingProjectsTotalsDtoV1)

export type GetFilteredProjectTotalsPathParams = { readonly "workspaceId": string }

export const GetFilteredProjectTotalsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetFilteredProjectTotalsRequestJson = ProjectTotalsRequestV1

export const GetFilteredProjectTotalsRequestJson = ProjectTotalsRequestV1

export type GetFilteredProjectTotals200 = globalThis.ReadonlyArray<SchedulingProjectsTotalsDtoV1>

export const GetFilteredProjectTotals200 = Schema.Array(SchedulingProjectsTotalsDtoV1)

export type GetProjectTotalsForSingleProjectParams = { readonly "start": string, readonly "end": string }

export const GetProjectTotalsForSingleProjectParams = Schema.Struct({ "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }) })

export type GetProjectTotalsForSingleProjectPathParams = { readonly "workspaceId": string, readonly "projectId": string }

export const GetProjectTotalsForSingleProjectPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }) })

export type GetProjectTotalsForSingleProject200 = SchedulingProjectsTotalsDtoV1

export const GetProjectTotalsForSingleProject200 = SchedulingProjectsTotalsDtoV1

export type PublishAssignmentsPathParams = { readonly "workspaceId": string }

export const PublishAssignmentsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type PublishAssignmentsRequestJson = PublishAssignmentsRequestV1

export const PublishAssignmentsRequestJson = PublishAssignmentsRequestV1

export type CreateRecurringPathParams = { readonly "workspaceId": string }

export const CreateRecurringPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateRecurringRequestJson = AssignmentCreateRequestV1

export const CreateRecurringRequestJson = AssignmentCreateRequestV1

export type CreateRecurring201 = globalThis.ReadonlyArray<AssignmentDtoV1>

export const CreateRecurring201 = Schema.Array(AssignmentDtoV1)

export type DeleteRRecurringAssignmentParams = { readonly "seriesUpdateOption"?: "THIS_ONE" | "THIS_AND_FOLLOWING" | "ALL" }

export const DeleteRRecurringAssignmentParams = Schema.Struct({ "seriesUpdateOption": Schema.optionalKey(Schema.Literals(["THIS_ONE", "THIS_AND_FOLLOWING", "ALL"])) })

export type DeleteRRecurringAssignmentPathParams = { readonly "workspaceId": string, readonly "assignmentId": string }

export const DeleteRRecurringAssignmentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "assignmentId": Schema.String.annotate({ "description": "Represents an assignment identifier across the system." }) })

export type DeleteRRecurringAssignment200 = globalThis.ReadonlyArray<AssignmentDtoV1>

export const DeleteRRecurringAssignment200 = Schema.Array(AssignmentDtoV1)

export type EditRecurringPathParams = { readonly "workspaceId": string, readonly "assignmentId": string }

export const EditRecurringPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "assignmentId": Schema.String.annotate({ "description": "Represents an assignment identifier across the system." }) })

export type EditRecurringRequestJson = AssignmentUpdateRequestV1

export const EditRecurringRequestJson = AssignmentUpdateRequestV1

export type EditRecurring200 = globalThis.ReadonlyArray<AssignmentDtoV1>

export const EditRecurring200 = Schema.Array(AssignmentDtoV1)

export type EditRecurringPeriodPathParams = { readonly "workspaceId": string, readonly "assignmentId": string }

export const EditRecurringPeriodPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "assignmentId": Schema.String.annotate({ "description": "Represents an assignment identifier across the system." }) })

export type EditRecurringPeriodRequestJson = RecurringAssignmentRequestV1

export const EditRecurringPeriodRequestJson = RecurringAssignmentRequestV1

export type EditRecurringPeriod200 = globalThis.ReadonlyArray<AssignmentDtoV1>

export const EditRecurringPeriod200 = Schema.Array(AssignmentDtoV1)

export type GetUserTotalsPathParams = { readonly "workspaceId": string }

export const GetUserTotalsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetUserTotalsRequestJson = GetUserTotalsRequestV1

export const GetUserTotalsRequestJson = GetUserTotalsRequestV1

export type GetUserTotals200 = globalThis.ReadonlyArray<SchedulingUsersTotalsDtoV1>

export const GetUserTotals200 = Schema.Array(SchedulingUsersTotalsDtoV1)

export type GetUserTotalsForSingleUserParams = { readonly "page"?: number, readonly "page-size"?: number, readonly "start": string, readonly "end": string }

export const GetUserTotalsForSingleUserParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "start": Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." }), "end": Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." }) })

export type GetUserTotalsForSingleUserPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const GetUserTotalsForSingleUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type GetUserTotalsForSingleUser200 = SchedulingUsersTotalsDtoV1

export const GetUserTotalsForSingleUser200 = SchedulingUsersTotalsDtoV1

export type CopyAssignmentPathParams = { readonly "workspaceId": string, readonly "assignmentId": string }

export const CopyAssignmentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "assignmentId": Schema.String.annotate({ "description": "Represents an assignment identifier across the system." }) })

export type CopyAssignmentRequestJson = CopyAssignmentRequestV1

export const CopyAssignmentRequestJson = CopyAssignmentRequestV1

export type CopyAssignment200 = globalThis.ReadonlyArray<AssignmentDtoV1>

export const CopyAssignment200 = Schema.Array(AssignmentDtoV1)

export type GetTagsParams = { readonly "name"?: string, readonly "strict-name-search"?: boolean, readonly "excluded-ids"?: string, readonly "sort-column"?: "ID" | "NAME", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number, readonly "archived"?: boolean }

export const GetTagsParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of tags that matches the provided string in their name." })), "strict-name-search": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to toggle on/off strict search mode. When set to true, search by name will only return tags whose name exactly matches the string value given for the 'name' parameter. When set to false, results will also include tags whose name contain the string value, but could be longer than the string value itself. For example, if there is a tag with the name 'applications', and the search value is 'app', setting strict-name-search to true will not return that tag in the results, whereas setting it to false will." })), "excluded-ids": Schema.optionalKey(Schema.String), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "NAME"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "archived": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Filters the result whether tags are archived or not." })) })

export type GetTagsPathParams = { readonly "workspaceId": string }

export const GetTagsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetTags200 = globalThis.ReadonlyArray<TagDtoV1>

export const GetTags200 = Schema.Array(TagDtoV1)

export type CreateNewTagPathParams = { readonly "workspaceId": string }

export const CreateNewTagPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateNewTagRequestJson = TagRequest

export const CreateNewTagRequestJson = TagRequest

export type CreateNewTag201 = TagDtoV1

export const CreateNewTag201 = TagDtoV1

export type GetTagPathParams = { readonly "workspaceId": string, readonly "id": string }

export const GetTagPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a tag identifier across the system." }) })

export type GetTag200 = TagDtoV1

export const GetTag200 = TagDtoV1

export type UpdateTagPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdateTagPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a tag identifier across the system." }) })

export type UpdateTagRequestJson = UpdateTagRequest

export const UpdateTagRequestJson = UpdateTagRequest

export type UpdateTag200 = TagDtoV1

export const UpdateTag200 = TagDtoV1

export type DeleteTagPathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeleteTagPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a tag identifier across the system." }) })

export type DeleteTag200 = TagDtoV1

export const DeleteTag200 = TagDtoV1

export type GetTemplatesParams = { readonly "name"?: string, readonly "cleansed"?: boolean, readonly "hydrated"?: boolean, readonly "page"?: number, readonly "page-size"?: number }

export const GetTemplatesParams = Schema.Struct({ "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of templates that contain the provided string in their name." })), "cleansed": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true will filter out inactive template projects and tasks." })), "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true will return hydrated template projects and tasks." })), "page": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) })

export type GetTemplatesPathParams = { readonly "workspaceId": string }

export const GetTemplatesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetTemplates200 = globalThis.ReadonlyArray<TemplateDto>

export const GetTemplates200 = Schema.Array(TemplateDto)

export type CreateManyPathParams = { readonly "workspaceId": string }

export const CreateManyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateManyRequestJson = globalThis.ReadonlyArray<TemplateRequest>

export const CreateManyRequestJson = Schema.Array(TemplateRequest)

export type CreateMany200 = globalThis.ReadonlyArray<TemplateDtoImpl>

export const CreateMany200 = Schema.Array(TemplateDtoImpl)

export type GetTemplateParams = { readonly "cleansed"?: boolean, readonly "hydrated"?: boolean }

export const GetTemplateParams = Schema.Struct({ "cleansed": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true will filter out inactive template projects and tasks." })), "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true will return hydrated template projects and tasks." })) })

export type GetTemplatePathParams = { readonly "workspaceId": string, readonly "templateId": string }

export const GetTemplatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "templateId": Schema.String.annotate({ "description": "Represents a template identifier across the system." }) })

export type GetTemplate200 = TemplateDto

export const GetTemplate200 = TemplateDto

export type Delete1PathParams = { readonly "workspaceId": string, readonly "templateId": string }

export const Delete1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "templateId": Schema.String.annotate({ "description": "Represents a template identifier across the system." }) })

export type Delete1200 = TemplateDtoImpl

export const Delete1200 = TemplateDtoImpl

export type UpdatePathParams = { readonly "workspaceId": string, readonly "templateId": string }

export const UpdatePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "templateId": Schema.String.annotate({ "description": "Represents a template identifier across the system." }) })

export type UpdateRequestJson = TemplatePatchRequest

export const UpdateRequestJson = TemplatePatchRequest

export type Update200 = TemplateDtoImpl

export const Update200 = TemplateDtoImpl

export type CreateTimeEntryPathParams = { readonly "workspaceId": string }

export const CreateTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateTimeEntryRequestJson = CreateTimeEntryRequest

export const CreateTimeEntryRequestJson = CreateTimeEntryRequest

export type CreateTimeEntry201 = TimeEntryDtoImplV1

export const CreateTimeEntry201 = TimeEntryDtoImplV1

export type GetMultipleTimeEntriesPathParams = { readonly "workspaceId": string }

export const GetMultipleTimeEntriesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetMultipleTimeEntriesRequestJson = GetTimeEntriesByIdsRequest

export const GetMultipleTimeEntriesRequestJson = GetTimeEntriesByIdsRequest

export type GetMultipleTimeEntries200 = globalThis.ReadonlyArray<TimeEntryWithRatesDtoV1>

export const GetMultipleTimeEntries200 = Schema.Array(TimeEntryWithRatesDtoV1)

export type UpdateInvoicedStatusPathParams = { readonly "workspaceId": string }

export const UpdateInvoicedStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type UpdateInvoicedStatusRequestJson = UpdateInvoicedStatusRequest

export const UpdateInvoicedStatusRequestJson = UpdateInvoicedStatusRequest

export type GetInProgressTimeEntriesParams = { readonly "page"?: number, readonly "page-size"?: number }

export const GetInProgressTimeEntriesParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(1000).annotate({ "expected": "a value less than or equal to 1000" }))) })

export type GetInProgressTimeEntriesPathParams = { readonly "workspaceId": string }

export const GetInProgressTimeEntriesPathParams = Schema.Struct({ "workspaceId": Schema.String })

export type GetTimeEntryParams = { readonly "hydrated"?: boolean }

export const GetTimeEntryParams = Schema.Struct({ "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether to include additional information of a time entry or not." })) })

export type GetTimeEntryPathParams = { readonly "workspaceId": string, readonly "id": string }

export const GetTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a time entry identifier across the system." }) })

export type GetTimeEntry200 = TimeEntryWithRatesDtoV1

export const GetTimeEntry200 = TimeEntryWithRatesDtoV1

export type UpdateTimeEntryPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdateTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a time entry identifier across the system." }) })

export type UpdateTimeEntryRequestJson = UpdateTimeEntryRequest

export const UpdateTimeEntryRequestJson = UpdateTimeEntryRequest

export type UpdateTimeEntry200 = TimeEntryDtoImplV1

export const UpdateTimeEntry200 = TimeEntryDtoImplV1

export type DeleteTimeEntryPathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeleteTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a time entry identifier across the system." }) })

export type CreateBalanceAssignmentPathParams = { readonly "workspaceId": string }

export const CreateBalanceAssignmentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }) })

export type CreateBalanceAssignmentRequestJson = CreateBalanceAssignmentV1Request

export const CreateBalanceAssignmentRequestJson = CreateBalanceAssignmentV1Request

export type GetBalanceAssignmentsForUserAndPolicyPathParams = { readonly "workspaceId": string, readonly "userId": string, readonly "policyId": string }

export const GetBalanceAssignmentsForUserAndPolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents policy identifier across the system." }) })

export type UpdateBalanceAssignmentPathParams = { readonly "workspaceId": string, readonly "balanceAssignmentId": string, readonly "userId": string, readonly "policyId": string }

export const UpdateBalanceAssignmentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "balanceAssignmentId": Schema.String.annotate({ "description": "Represents balance assignment identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents policy identifier across the system." }) })

export type UpdateBalanceAssignmentRequestJson = UpdateBalanceAssignmentV1Request

export const UpdateBalanceAssignmentRequestJson = UpdateBalanceAssignmentV1Request

export type DeleteBalanceAssignmentPathParams = { readonly "workspaceId": string, readonly "balanceAssignmentId": string, readonly "userId": string, readonly "policyId": string }

export const DeleteBalanceAssignmentPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents workspace identifier across the system." }), "balanceAssignmentId": Schema.String.annotate({ "description": "Represents balance assignment identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents user identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents policy identifier across the system." }) })

export type DeleteBalanceAssignmentRequestJson = DeleteBalanceAssignmentV1Request

export const DeleteBalanceAssignmentRequestJson = DeleteBalanceAssignmentV1Request

export type GetBalancesForPolicyParams = { readonly "page"?: number, readonly "page-size"?: number, readonly "sort"?: "USER" | "POLICY" | "USED" | "BALANCE" | "TOTAL", readonly "sort-order"?: "ASCENDING" | "DESCENDING" }

export const GetBalancesForPolicyParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isLessThanOrEqualTo(1000).annotate({ "expected": "a value less than or equal to 1000" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(200).annotate({ "expected": "a value less than or equal to 200" }))), "sort": Schema.optionalKey(Schema.Literals(["USER", "POLICY", "USED", "BALANCE", "TOTAL"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])) })

export type GetBalancesForPolicyPathParams = { readonly "workspaceId": string, readonly "policyId": string }

export const GetBalancesForPolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type UpdateBalancePathParams = { readonly "workspaceId": string, readonly "policyId": string }

export const UpdateBalancePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type UpdateBalanceRequestJson = UpdateBalanceRequestV1

export const UpdateBalanceRequestJson = UpdateBalanceRequestV1

export type GetBalancesForUserParams = { readonly "page"?: string, readonly "page-size"?: string, readonly "sort"?: "USER" | "POLICY" | "USED" | "BALANCE" | "TOTAL", readonly "sort-order"?: "ASCENDING" | "DESCENDING" }

export const GetBalancesForUserParams = Schema.Struct({ "page": Schema.optionalKey(Schema.String), "page-size": Schema.optionalKey(Schema.String), "sort": Schema.optionalKey(Schema.Literals(["USER", "POLICY", "USED", "BALANCE", "TOTAL"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])) })

export type GetBalancesForUserPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const GetBalancesForUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type FindPoliciesForWorkspaceParams = { readonly "page"?: string, readonly "page-size"?: number, readonly "name"?: string, readonly "status"?: "ACTIVE" | "ARCHIVED" | "ALL", readonly "sort-column"?: string, readonly "sort-order"?: string }

export const FindPoliciesForWorkspaceParams = Schema.Struct({ "page": Schema.optionalKey(Schema.String), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" })).check(Schema.isLessThanOrEqualTo(200).annotate({ "expected": "a value less than or equal to 200" }))), "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of policies that contain the provided string in their name." })), "status": Schema.optionalKey(Schema.Literals(["ACTIVE", "ARCHIVED", "ALL"])), "sort-column": Schema.optionalKey(Schema.String), "sort-order": Schema.optionalKey(Schema.String) })

export type FindPoliciesForWorkspacePathParams = { readonly "workspaceId": string }

export const FindPoliciesForWorkspacePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type FindPoliciesForWorkspace200 = globalThis.ReadonlyArray<PolicyDtoV1>

export const FindPoliciesForWorkspace200 = Schema.Array(PolicyDtoV1)

export type CreatePolicyPathParams = { readonly "workspaceId": string }

export const CreatePolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreatePolicyRequestJson = CreatePolicyRequestV1

export const CreatePolicyRequestJson = CreatePolicyRequestV1

export type CreatePolicy201 = PolicyDtoV1

export const CreatePolicy201 = PolicyDtoV1

export type GetPolicyPathParams = { readonly "workspaceId": string, readonly "id": string }

export const GetPolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type GetPolicy200 = PolicyDtoV1

export const GetPolicy200 = PolicyDtoV1

export type UpdatePolicyPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdatePolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type UpdatePolicyRequestJson = UpdatePolicyRequestV1

export const UpdatePolicyRequestJson = UpdatePolicyRequestV1

export type UpdatePolicy200 = PolicyDtoV1

export const UpdatePolicy200 = PolicyDtoV1

export type DeletePolicyPathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeletePolicyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type UpdatePolicyStatusPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdatePolicyStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type UpdatePolicyStatusRequestJson = ChangePolicyStatusRequestV1

export const UpdatePolicyStatusRequestJson = ChangePolicyStatusRequestV1

export type UpdatePolicyStatus200 = PolicyDtoV1

export const UpdatePolicyStatus200 = PolicyDtoV1

export type CreateTimeOffRequestParams = { readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const CreateTimeOffRequestParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"]).annotate({ "description": "Represents time view mode used to display dates." })) })

export type CreateTimeOffRequestPathParams = { readonly "workspaceId": string, readonly "policyId": string }

export const CreateTimeOffRequestPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }) })

export type CreateTimeOffRequestRequestJson = CreateTimeOffRequestV1Request

export const CreateTimeOffRequestRequestJson = CreateTimeOffRequestV1Request

export type CreateTimeOffRequest200 = TimeOffRequestFullV1Dto

export const CreateTimeOffRequest200 = TimeOffRequestFullV1Dto

export type DeleteTimeOffRequestParams = { readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const DeleteTimeOffRequestParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"]).annotate({ "description": "Represents time view mode used to display dates." })) })

export type DeleteTimeOffRequestPathParams = { readonly "workspaceId": string, readonly "policyId": string, readonly "requestId": string }

export const DeleteTimeOffRequestPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }), "requestId": Schema.String.annotate({ "description": "Represents a time off request identifier across the system." }) })

export type DeleteTimeOffRequest200 = TimeOffRequestV1Dto

export const DeleteTimeOffRequest200 = TimeOffRequestV1Dto

export type ChangeTimeOffRequestStatusParams = { readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const ChangeTimeOffRequestStatusParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"]).annotate({ "description": "Represents time view mode used to display dates." })) })

export type ChangeTimeOffRequestStatusPathParams = { readonly "workspaceId": string, readonly "policyId": string, readonly "requestId": string }

export const ChangeTimeOffRequestStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }), "requestId": Schema.String.annotate({ "description": "Represents a time off request identifier across the system." }) })

export type ChangeTimeOffRequestStatusRequestJson = StatusTimeOffRequestV1Request

export const ChangeTimeOffRequestStatusRequestJson = StatusTimeOffRequestV1Request

export type ChangeTimeOffRequestStatus200 = TimeOffRequestV1Dto

export const ChangeTimeOffRequestStatus200 = TimeOffRequestV1Dto

export type CreateTimeOffRequestForOtherParams = { readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const CreateTimeOffRequestForOtherParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"]).annotate({ "description": "Represents time view mode used to display dates." })) })

export type CreateTimeOffRequestForOtherPathParams = { readonly "workspaceId": string, readonly "policyId": string, readonly "userId": string }

export const CreateTimeOffRequestForOtherPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "policyId": Schema.String.annotate({ "description": "Represents a policy identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type CreateTimeOffRequestForOtherRequestJson = CreateTimeOffRequestV1Request

export const CreateTimeOffRequestForOtherRequestJson = CreateTimeOffRequestV1Request

export type CreateTimeOffRequestForOther200 = TimeOffRequestFullV1Dto

export const CreateTimeOffRequestForOther200 = TimeOffRequestFullV1Dto

export type GetTimeOffRequestPathParams = { readonly "workspaceId": string }

export const GetTimeOffRequestPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetTimeOffRequestRequestJson = GetTimeOffRequestsV1Request

export const GetTimeOffRequestRequestJson = GetTimeOffRequestsV1Request

export type GetTimeOffRequest200 = TimeOffRequestsWithCountV1Dto

export const GetTimeOffRequest200 = TimeOffRequestsWithCountV1Dto

export type GetUserGroupsParams = { readonly "project-id"?: string, readonly "name"?: string, readonly "sort-column"?: "ID" | "NAME", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number, readonly "includeTeamManagers"?: boolean }

export const GetUserGroupsParams = Schema.Struct({ "project-id": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of groups that matches the string provided in their name." })), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "NAME"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "includeTeamManagers": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If provided, you'll get a list of team managers assigned to this user group." })) })

export type GetUserGroupsPathParams = { readonly "workspaceId": string }

export const GetUserGroupsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetUserGroups200 = globalThis.ReadonlyArray<UserGroupDtoV1>

export const GetUserGroups200 = Schema.Array(UserGroupDtoV1)

export type CreateUserGroupPathParams = { readonly "workspaceId": string }

export const CreateUserGroupPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateUserGroupRequestJson = UserGroupRequest

export const CreateUserGroupRequestJson = UserGroupRequest

export type CreateUserGroup201 = UserGroupDtoV1

export const CreateUserGroup201 = UserGroupDtoV1

export type UpdateUserGroupPathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdateUserGroupPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a user group identifier across the system." }) })

export type UpdateUserGroupRequestJson = UpdateUserGroupRequest

export const UpdateUserGroupRequestJson = UpdateUserGroupRequest

export type UpdateUserGroup200 = UserGroupDtoV1

export const UpdateUserGroup200 = UserGroupDtoV1

export type DeleteUserGroupPathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeleteUserGroupPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a user group identifier across the system." }) })

export type DeleteUserGroup200 = UserGroupDtoV1

export const DeleteUserGroup200 = UserGroupDtoV1

export type AddUserPathParams = { readonly "workspaceId": string, readonly "userGroupId": string }

export const AddUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userGroupId": Schema.String.annotate({ "description": "Represents a user group identifier across the system." }) })

export type AddUserRequestJson = UserGroupUserRequest

export const AddUserRequestJson = UserGroupUserRequest

export type AddUser200 = UserGroupDtoV1

export const AddUser200 = UserGroupDtoV1

export type DeleteUserPathParams = { readonly "workspaceId": string, readonly "userGroupId": string, readonly "userId": string }

export const DeleteUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userGroupId": Schema.String.annotate({ "description": "Represents a user group identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type DeleteUser200 = UserGroupDtoV1

export const DeleteUser200 = UserGroupDtoV1

export type GetTimeEntriesParams = { readonly "description"?: string, readonly "start"?: string, readonly "end"?: string, readonly "project"?: string, readonly "task"?: string, readonly "tags"?: globalThis.ReadonlyArray<string>, readonly "project-required"?: boolean, readonly "task-required"?: boolean, readonly "hydrated"?: boolean, readonly "page"?: number, readonly "page-size"?: number, readonly "in-progress"?: string, readonly "get-week-before"?: string, readonly "timeViewMode"?: string }

export const GetTimeEntriesParams = Schema.Struct({ "description": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a term for searching time entries by description." })), "start": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a start date in the yyyy-MM-ddThh:mm:ssZ format." })), "end": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an end date in the yyyy-MM-ddThh:mm:ssZ format." })), "project": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of time entries that matches the provided string in their project id." })), "task": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of time entries that matches the provided string in their task id." })), "tags": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of time entries that matches the provided string(s) in their tag id(s)." })).annotate({ "description": "If provided, you'll get a filtered list of time entries that matches the provided string(s) in their tag id(s)." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "project-required": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether to only get time entries which have a project." })), "task-required": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether to only get time entries which have tasks." })), "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Flag to set whether to include additional information on time entries or not." })), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "in-progress": Schema.optionalKey(Schema.String), "get-week-before": Schema.optionalKey(Schema.String.annotate({ "description": "Valid yyyy-MM-ddThh:mm:ssZ format date. If provided, filters results within the week before the datetime provided and only those entries with assigned project or task." })), "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type GetTimeEntriesPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const GetTimeEntriesPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type GetTimeEntries200 = globalThis.ReadonlyArray<TimeEntryWithRatesDtoV1>

export const GetTimeEntries200 = Schema.Array(TimeEntryWithRatesDtoV1)

export type ReplaceManyParams = { readonly "hydrated"?: boolean, readonly "timeViewMode"?: string }

export const ReplaceManyParams = Schema.Struct({ "hydrated": Schema.optionalKey(Schema.Boolean.annotate({ "description": "If set to true, results will contain additional information about the time entry." })), "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type ReplaceManyPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const ReplaceManyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type ReplaceManyRequestJson = globalThis.ReadonlyArray<UpdateTimeEntryBulkRequest>

export const ReplaceManyRequestJson = Schema.Array(UpdateTimeEntryBulkRequest).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" }))

export type ReplaceMany200 = globalThis.ReadonlyArray<TimeEntryDtoV1>

export const ReplaceMany200 = Schema.Array(TimeEntryDtoV1)

export type CreateForOthersParams = { readonly "from-entry"?: string, readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW" }

export const CreateForOthersParams = Schema.Struct({ "from-entry": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a time entry identifier across the system." })), "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"])) })

export type CreateForOthersPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const CreateForOthersPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type CreateForOthersRequestJson = CreateTimeEntryRequest

export const CreateForOthersRequestJson = CreateTimeEntryRequest

export type CreateForOthers201 = TimeEntryDtoImplV1

export const CreateForOthers201 = TimeEntryDtoImplV1

export type DeleteManyParams = { readonly "time-entry-ids": globalThis.ReadonlyArray<string> }

export const DeleteManyParams = Schema.Struct({ "time-entry-ids": Schema.Array(Schema.String.annotate({ "description": "Represents a list of time entry ids to delete." })).annotate({ "description": "Represents a list of time entry ids to delete." }) })

export type DeleteManyPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const DeleteManyPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type DeleteMany200 = globalThis.ReadonlyArray<TimeEntryDtoImplV1>

export const DeleteMany200 = Schema.Array(TimeEntryDtoImplV1)

export type StopRunningTimeEntryPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const StopRunningTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type StopRunningTimeEntryRequestJson = StopTimeEntryRequest

export const StopRunningTimeEntryRequestJson = StopTimeEntryRequest

export type StopRunningTimeEntry200 = TimeEntryDtoImplV1

export const StopRunningTimeEntry200 = TimeEntryDtoImplV1

export type DuplicateTimeEntryParams = { readonly "timeViewMode"?: string }

export const DuplicateTimeEntryParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries." })) })

export type DuplicateTimeEntryPathParams = { readonly "workspaceId": string, readonly "userId": string, readonly "id": string }

export const DuplicateTimeEntryPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a time entry identifier across the system." }) })

export type DuplicateTimeEntry201 = TimeEntryDtoImplV1

export const DuplicateTimeEntry201 = TimeEntryDtoImplV1

export type GetUsersOfWorkspaceParams = { readonly "email"?: string, readonly "project-id"?: string, readonly "status"?: "PENDING" | "ACTIVE" | "DECLINED" | "INACTIVE" | "ALL", readonly "account-statuses"?: string, readonly "name"?: string, readonly "sort-column"?: "ID" | "EMAIL" | "NAME" | "NAME_LOWERCASE" | "ACCESS" | "HOURLYRATE" | "COSTRATE", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number, readonly "memberships"?: "ALL" | "NONE" | "WORKSPACE" | "PROJECT" | "USERGROUP", readonly "include-roles": string }

export const GetUsersOfWorkspaceParams = Schema.Struct({ "email": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of users that contain the provided string in their email address." })), "project-id": Schema.optionalKey(Schema.String), "status": Schema.optionalKey(Schema.Literals(["PENDING", "ACTIVE", "DECLINED", "INACTIVE", "ALL"])), "account-statuses": Schema.optionalKey(Schema.String), "name": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get a filtered list of users that contain the provided string in their name" })), "sort-column": Schema.optionalKey(Schema.Literals(["ID", "EMAIL", "NAME", "NAME_LOWERCASE", "ACCESS", "HOURLYRATE", "COSTRATE"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "memberships": Schema.optionalKey(Schema.Literals(["ALL", "NONE", "WORKSPACE", "PROJECT", "USERGROUP"])), "include-roles": Schema.String })

export type GetUsersOfWorkspacePathParams = { readonly "workspaceId": string }

export const GetUsersOfWorkspacePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetUsersOfWorkspace200 = globalThis.ReadonlyArray<UserDtoV1>

export const GetUsersOfWorkspace200 = Schema.Array(UserDtoV1)

export type AddUsersParams = { readonly "send-email": string }

export const AddUsersParams = Schema.Struct({ "send-email": Schema.String })

export type AddUsersPathParams = { readonly "workspaceId": string }

export const AddUsersPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type AddUsersRequestJson = AddUserToWorkspaceRequest

export const AddUsersRequestJson = AddUserToWorkspaceRequest

export type AddUsers200 = WorkspaceDtoV1

export const AddUsers200 = WorkspaceDtoV1

export type FilterUsersOfWorkspacePathParams = { readonly "workspaceId": string }

export const FilterUsersOfWorkspacePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type FilterUsersOfWorkspaceRequestJson = GetUsersRequestV1

export const FilterUsersOfWorkspaceRequestJson = GetUsersRequestV1

export type FilterUsersOfWorkspace200 = globalThis.ReadonlyArray<UserDtoV1>

export const FilterUsersOfWorkspace200 = Schema.Array(UserDtoV1)

export type UpdateUserStatusPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const UpdateUserStatusPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type UpdateUserStatusRequestJson = UpdateUserStatusRequest

export const UpdateUserStatusRequestJson = UpdateUserStatusRequest

export type UpdateUserStatus200 = WorkspaceDtoV1

export const UpdateUserStatus200 = WorkspaceDtoV1

export type RemoveMemberPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const RemoveMemberPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type RemoveMember200 = WorkspaceDtoV1

export const RemoveMember200 = WorkspaceDtoV1

export type SetCostRateForUserPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const SetCostRateForUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type SetCostRateForUserRequestJson = CostRateRequestV1

export const SetCostRateForUserRequestJson = CostRateRequestV1

export type SetCostRateForUser200 = WorkspaceDtoV1

export const SetCostRateForUser200 = WorkspaceDtoV1

export type UpsertUserCustomFieldValuePathParams = { readonly "workspaceId": string, readonly "userId": string, readonly "customFieldId": string }

export const UpsertUserCustomFieldValuePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }), "customFieldId": Schema.String.annotate({ "description": "Represents custom field identifier across the system." }) })

export type UpsertUserCustomFieldValueRequestJson = UpsertUserCustomFieldRequestV1

export const UpsertUserCustomFieldValueRequestJson = UpsertUserCustomFieldRequestV1

export type UpsertUserCustomFieldValue201 = UserCustomFieldValueDtoV1

export const UpsertUserCustomFieldValue201 = UserCustomFieldValueDtoV1

export type SetHourlyRateForUserPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const SetHourlyRateForUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type SetHourlyRateForUserRequestJson = HourlyRateRequestV1

export const SetHourlyRateForUserRequestJson = HourlyRateRequestV1

export type SetHourlyRateForUser200 = WorkspaceDtoV1

export const SetHourlyRateForUser200 = WorkspaceDtoV1

export type GetManagersOfUserParams = { readonly "sort-column"?: "ID" | "EMAIL" | "NAME" | "NAME_LOWERCASE" | "ACCESS" | "HOURLYRATE" | "COSTRATE", readonly "sort-order"?: "ASCENDING" | "DESCENDING", readonly "page"?: number, readonly "page-size"?: number }

export const GetManagersOfUserParams = Schema.Struct({ "sort-column": Schema.optionalKey(Schema.Literals(["ID", "EMAIL", "NAME", "NAME_LOWERCASE", "ACCESS", "HOURLYRATE", "COSTRATE"])), "sort-order": Schema.optionalKey(Schema.Literals(["ASCENDING", "DESCENDING"])), "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "page-size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type GetManagersOfUserPathParams = { readonly "workspaceId": string, readonly "userId": string }

export const GetManagersOfUserPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type GetManagersOfUser200 = globalThis.ReadonlyArray<UserDtoV1>

export const GetManagersOfUser200 = Schema.Array(UserDtoV1)

export type CreateUserRolePathParams = { readonly "workspaceId": string, readonly "userId": string }

export const CreateUserRolePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type CreateUserRoleRequestJson = RoleRequestV1

export const CreateUserRoleRequestJson = RoleRequestV1

export type CreateUserRole201 = globalThis.ReadonlyArray<RoleDetailsDtoV1>

export const CreateUserRole201 = Schema.Array(RoleDetailsDtoV1)

export type DeleteUserRolePathParams = { readonly "workspaceId": string, readonly "userId": string }

export const DeleteUserRolePathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }) })

export type DeleteUserRoleRequestJson = RoleRequestV1

export const DeleteUserRoleRequestJson = RoleRequestV1

export type GetWebhooksParams = { readonly "type"?: "USER_CREATED" | "SYSTEM" | "ADDON" }

export const GetWebhooksParams = Schema.Struct({ "type": Schema.optionalKey(Schema.Literals(["USER_CREATED", "SYSTEM", "ADDON"])) })

export type GetWebhooksPathParams = { readonly "workspaceId": string }

export const GetWebhooksPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetWebhooks200 = WebhooksDtoV1

export const GetWebhooks200 = WebhooksDtoV1

export type CreateWebhookPathParams = { readonly "workspaceId": string }

export const CreateWebhookPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type CreateWebhookRequestJson = CreateWebhookRequestV1

export const CreateWebhookRequestJson = CreateWebhookRequestV1

export type CreateWebhook201 = WebhookDtoV1

export const CreateWebhook201 = WebhookDtoV1

export type GetWebhookPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const GetWebhookPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type GetWebhook200 = WebhookDtoV1

export const GetWebhook200 = WebhookDtoV1

export type UpdateWebhookPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const UpdateWebhookPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type UpdateWebhookRequestJson = UpdateWebhookRequestV1

export const UpdateWebhookRequestJson = UpdateWebhookRequestV1

export type UpdateWebhook200 = WebhookDtoV1

export const UpdateWebhook200 = WebhookDtoV1

export type DeleteWebhookPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const DeleteWebhookPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type GetLogsForWebhookParams = { readonly "page"?: number, readonly "size"?: number }

export const GetLogsForWebhookParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))) })

export type GetLogsForWebhookPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const GetLogsForWebhookPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type GetLogsForWebhookRequestJson = WebhookLogSearchRequestV1

export const GetLogsForWebhookRequestJson = WebhookLogSearchRequestV1

export type GetLogsForWebhook200 = globalThis.ReadonlyArray<WebhookLogDtoV1>

export const GetLogsForWebhook200 = Schema.Array(WebhookLogDtoV1)

export type GetWebhookEventStatusesWithLatestLogParams = { readonly "page"?: number, readonly "size"?: number, readonly "statuses"?: "SUCCEEDED" | "RETRYING" | "FAILED" }

export const GetWebhookEventStatusesWithLatestLogParams = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "size": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "statuses": Schema.optionalKey(Schema.Literals(["SUCCEEDED", "RETRYING", "FAILED"])) })

export type GetWebhookEventStatusesWithLatestLogPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const GetWebhookEventStatusesWithLatestLogPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type GetWebhookEventStatusesWithLatestLog200 = globalThis.ReadonlyArray<WebhookEventStatusWithLatestLogDtoV1>

export const GetWebhookEventStatusesWithLatestLog200 = Schema.Array(WebhookEventStatusWithLatestLogDtoV1)

export type GenerateNewTokenPathParams = { readonly "workspaceId": string, readonly "webhookId": string }

export const GenerateNewTokenPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "webhookId": Schema.String.annotate({ "description": "Represents a webhook identifier across the system." }) })

export type GenerateNewToken200 = WebhookDtoV1

export const GenerateNewToken200 = WebhookDtoV1

export type GenerateSharedReportV1Params = { readonly "dateRangeStart"?: string, readonly "dateRangeEnd"?: string, readonly "sortOrder"?: string, readonly "sortColumn"?: string, readonly "exportType"?: string, readonly "page"?: number, readonly "pageSize"?: number, readonly "timeViewMode"?: string }

export const GenerateSharedReportV1Params = Schema.Struct({ "dateRangeStart": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the start date following this format YYYY-MM-DDTHH:MM:SS.sssZ." })), "dateRangeEnd": Schema.optionalKey(Schema.String.annotate({ "description": "Provide the end date following this format YYYY-MM-DDTHH:MM:SS.sssZ." })), "sortOrder": Schema.optionalKey(Schema.String.annotate({ "description": "Sort result in ascending or descending order" })), "sortColumn": Schema.optionalKey(Schema.String.annotate({ "description": "If provided, you'll get result sorted by sort column." })), "exportType": Schema.optionalKey(Schema.String.annotate({ "description": "Represents an export type of shared report" })), "page": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries. TIME_SENSITIVE_VIEW if not provided." })) })

export type GenerateSharedReportV1PathParams = { readonly "id": string }

export const GenerateSharedReportV1PathParams = Schema.Struct({ "id": Schema.String.annotate({ "description": "Represents a shared report identifier across the system." }) })

export type GenerateAttendanceReportParams = { readonly "timeViewMode"?: string }

export const GenerateAttendanceReportParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries. TIME_SENSITIVE_VIEW if not provided." })) })

export type GenerateAttendanceReportPathParams = { readonly "workspaceId": string }

export const GenerateAttendanceReportPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GenerateAttendanceReportRequestJson = AttendanceReportFilterV1

export const GenerateAttendanceReportRequestJson = AttendanceReportFilterV1

export type GenerateDetailedReportParams = { readonly "timeViewMode"?: string }

export const GenerateDetailedReportParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries. TIME_SENSITIVE_VIEW if not provided." })) })

export type GenerateDetailedReportPathParams = { readonly "workspaceId": string }

export const GenerateDetailedReportPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GenerateDetailedReportRequestJson = DetailedReportFilterV1

export const GenerateDetailedReportRequestJson = DetailedReportFilterV1

export type GenerateDetailedReportV1PathParams = { readonly "workspaceId": string }

export const GenerateDetailedReportV1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GenerateDetailedReportV1RequestJson = ExpenseReportFilterV1

export const GenerateDetailedReportV1RequestJson = ExpenseReportFilterV1

export type GenerateDetailedReportV1200 = ExpenseDetailedReportDtoV1

export const GenerateDetailedReportV1200 = ExpenseDetailedReportDtoV1

export type GenerateSummaryReportParams = { readonly "timeViewMode"?: string }

export const GenerateSummaryReportParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries. TIME_SENSITIVE_VIEW if not provided." })) })

export type GenerateSummaryReportPathParams = { readonly "workspaceId": string }

export const GenerateSummaryReportPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GenerateSummaryReportRequestJson = SummaryReportFilterV1

export const GenerateSummaryReportRequestJson = SummaryReportFilterV1

export type GenerateWeeklyReportParams = { readonly "timeViewMode"?: string }

export const GenerateWeeklyReportParams = Schema.Struct({ "timeViewMode": Schema.optionalKey(Schema.String.annotate({ "description": "Represents time view mode used to display time entries. TIME_SENSITIVE_VIEW if not provided." })) })

export type GenerateWeeklyReportPathParams = { readonly "workspaceId": string }

export const GenerateWeeklyReportPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GenerateWeeklyReportRequestJson = WeeklyReportFilterV1

export const GenerateWeeklyReportRequestJson = WeeklyReportFilterV1

export type GetSharedReportsV1Params = { readonly "page"?: number, readonly "pageSize"?: number, readonly "sharedReportsFilter"?: "ALL" | "ALL_ADMIN" | "CREATED_BY_ME" | "SHARED_WITH_ME" }

export const GetSharedReportsV1Params = Schema.Struct({ "page": Schema.optionalKey(Schema.Number.annotate({ "description": "Page number.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "pageSize": Schema.optionalKey(Schema.Number.annotate({ "description": "Page size.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" })).check(Schema.isGreaterThanOrEqualTo(1).annotate({ "expected": "a value greater than or equal to 1" }))), "sharedReportsFilter": Schema.optionalKey(Schema.Literals(["ALL", "ALL_ADMIN", "CREATED_BY_ME", "SHARED_WITH_ME"]).annotate({ "description": "Filters shared reports by origin." })) })

export type GetSharedReportsV1PathParams = { readonly "workspaceId": string }

export const GetSharedReportsV1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type SaveSharedReportV1PathParams = { readonly "workspaceId": string }

export const SaveSharedReportV1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type SaveSharedReportV1RequestJson = SharedReportRequestV1

export const SaveSharedReportV1RequestJson = SharedReportRequestV1

export type UpdateSharedReportV1PathParams = { readonly "workspaceId": string, readonly "id": string }

export const UpdateSharedReportV1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a shared report identifier across the system." }) })

export type UpdateSharedReportV1RequestJson = UpdateSharedReportRequestV1

export const UpdateSharedReportV1RequestJson = UpdateSharedReportRequestV1

export type DeleteSharedReportV1PathParams = { readonly "workspaceId": string, readonly "id": string }

export const DeleteSharedReportV1PathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }), "id": Schema.String.annotate({ "description": "Represents a shared report identifier across the system." }) })

export type GetAuditLogsPathParams = { readonly "workspaceId": string }

export const GetAuditLogsPathParams = Schema.Struct({ "workspaceId": Schema.String.annotate({ "description": "Represents a workspace identifier across the system." }) })

export type GetAuditLogsRequestJson = AuditLogGetRequestV1

export const GetAuditLogsRequestJson = AuditLogGetRequestV1

export type GetAuditLogs200 = PageableV1ListAuditLogDtoV1

export const GetAuditLogs200 = PageableV1ListAuditLogDtoV1

export interface OperationConfig {
  /**
   * Whether or not the response should be included in the value returned from
   * an operation.
   *
   * If set to `true`, a tuple of `[A, HttpClientResponse]` will be returned,
   * where `A` is the success type of the operation.
   *
   * If set to `false`, only the success type of the operation will be returned.
   */
  readonly includeResponse?: boolean | undefined
}

/**
 * A utility type which optionally includes the response in the return result
 * of an operation based upon the value of the `includeResponse` configuration
 * option.
 */
export type WithOptionalResponse<A, Config extends OperationConfig | undefined> = Config extends {
  readonly includeResponse: true
} ? [A, HttpClientResponse.HttpClientResponse]
  : Config extends { readonly includeResponse?: false | undefined } | undefined ? A
  : A | [A, HttpClientResponse.HttpClientResponse]

export const make = <E, R>(
  httpClient: HttpClient.HttpClient.With<E, R>,
  options: {
    readonly transformClient?: ((client: HttpClient.HttpClient.With<E, R>) => Effect.Effect<HttpClient.HttpClient.With<E, R>>) | undefined
  } = {}
): ClockifyApi<E, R> => {
  const unexpectedStatus = (response: HttpClientResponse.HttpClientResponse) =>
    Effect.flatMap(
      Effect.orElseSucceed(response.json, () => "Unexpected status code"),
      (description) =>
        Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.StatusCodeError({
              request: response.request,
              response,
              description: typeof description === "string" ? description : JSON.stringify(description),
            }),
          }),
        ),
    )
  const withResponse = <Config extends OperationConfig>(config: Config | undefined) => (
    f: (response: HttpClientResponse.HttpClientResponse) => Effect.Effect<any, any>,
  ): (request: HttpClientRequest.HttpClientRequest) => Effect.Effect<any, any, R> => {
    const withOptionalResponse = (
      config?.includeResponse
        ? (response: HttpClientResponse.HttpClientResponse) => Effect.map(f(response), (a) => [a, response])
        : (response: HttpClientResponse.HttpClientResponse) => f(response)
    ) as any
    return options?.transformClient
      ? (request) =>
          Effect.flatMap(
            Effect.flatMap(options.transformClient!(httpClient), (client) => client.execute(request)),
            withOptionalResponse
          )
      : (request) => Effect.flatMap(httpClient.execute(request), withOptionalResponse)
  }
  const __encodePathParam = (
    name: string,
    value: unknown,
    style: "simple" | "label" | "matrix",
    explode: boolean,
  ): string => {
    const encode = (value: unknown): string => {
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
        throw new TypeError("Path parameters must be scalars or arrays of scalars")
      }
      return encodeURIComponent(String(value)).replace(/[!'()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase())
    }
    const values = Array.isArray(value) ? value.map(encode) : [encode(value)]
    if (values.length === 0) throw new TypeError("Path parameter arrays must be non-empty")
    switch (style) {
      case "simple": {
        const result = values.join(",")
        if (result === "") throw new TypeError("Path parameters must be non-empty")
        return result
      }
      case "label": return "." + values.join(explode ? "." : ",")
      case "matrix": {
        const prefix = ";" + encode(name)
        return explode
          ? values.map((value) => prefix + (value === "" ? "" : "=" + value)).join("")
          : prefix + "=" + values.join(",")
      }
    }
  }
  const __makePathRequest = (
    method: (url: string) => HttpClientRequest.HttpClientRequest,
    parameters: ReadonlyArray<unknown>,
    getPath: () => string,
  ) => Effect.suspend(() => {
    const fail = (description: string, cause?: unknown) => Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.InvalidUrlError({
          request: method(""),
          cause,
          description,
        }),
      }),
    )
    if (parameters.some((value) => typeof value === "string" && (value === "" || /^(?:\.|%2e){1,2}$/i.test(value)))) {
      return fail("Path parameters must be non-empty and cannot be dot segments")
    }
    let path: string
    try {
      path = getPath()
    } catch (cause) {
      return fail("Failed to encode path parameter", cause)
    }
    if (path.split("/").some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment))) {
      return fail("Request paths cannot contain dot segments")
    }
    return Effect.succeed(method(path))
  })
  const decodeSuccess =
    <Schema extends Schema.Constraint>(schema: Schema) =>
    (response: HttpClientResponse.HttpClientResponse) =>
      HttpClientResponse.schemaBodyJson(schema)(response)
  return {
    httpClient,
    "uploadImage": (options: Parameters<ClockifyApi["uploadImage"]>[0]) => HttpClientRequest.post("/v1/file/image").pipe(
      HttpClientRequest.bodyFormDataRecord(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UploadImage200),
      orElse: unexpectedStatus
    }))
    ),
    "getLoggedUser": (options: Parameters<ClockifyApi["getLoggedUser"]>[0]) => HttpClientRequest.get("/v1/user").pipe(
      HttpClientRequest.setUrlParams({ "include-memberships": options?.params?.["include-memberships"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetLoggedUser200),
      orElse: unexpectedStatus
    }))
    ),
    "getWorkspacesOfUser": (options: Parameters<ClockifyApi["getWorkspacesOfUser"]>[0]) => HttpClientRequest.get("/v1/workspaces").pipe(
      HttpClientRequest.setUrlParams({ "roles": options?.params?.["roles"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetWorkspacesOfUser200),
      orElse: unexpectedStatus
    }))
    ),
    "createWorkspace": (options: Parameters<ClockifyApi["createWorkspace"]>[0]) => HttpClientRequest.post("/v1/workspaces").pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateWorkspace201),
      orElse: unexpectedStatus
    }))
    ),
    "getWorkspaceOfUser": (workspaceId, options: Parameters<ClockifyApi["getWorkspaceOfUser"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetWorkspaceOfUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getAddonWebhooks": (workspaceId, addonId, options: Parameters<ClockifyApi["getAddonWebhooks"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, addonId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/addons/" + __encodePathParam("addonId", addonId, "simple", false) + "/webhooks").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAddonWebhooks200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getApprovalRequests": (workspaceId, options: Parameters<ClockifyApi["getApprovalRequests"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "status": options?.params?.["status"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "types": options?.params?.["types"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetApprovalRequests200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createApprrovalRequest": (workspaceId, options: Parameters<ClockifyApi["createApprrovalRequest"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateApprrovalRequest201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "resubmitApprovalRequest": (workspaceId, options: Parameters<ClockifyApi["resubmitApprovalRequest"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/resubmit-entries-for-approval").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createApprovalForOtherDeprecated": (workspaceId, userId, options: Parameters<ClockifyApi["createApprovalForOtherDeprecated"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/users/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateApprovalForOtherDeprecated201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "resubmitApprovalRequestForOther": (workspaceId, userId, options: Parameters<ClockifyApi["resubmitApprovalRequestForOther"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/users/" + __encodePathParam("userId", userId, "simple", false) + "/resubmit-entries-for-approval").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createApprovalForOtherWithType": (workspaceId, userId, type, options: Parameters<ClockifyApi["createApprovalForOtherWithType"]>[3]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId, type], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/users/" + __encodePathParam("userId", userId, "simple", false) + "/" + __encodePathParam("type", type, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateApprovalForOtherWithType201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateApprovalStatus": (workspaceId, approvalRequestId, options: Parameters<ClockifyApi["updateApprovalStatus"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, approvalRequestId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/" + __encodePathParam("approvalRequestId", approvalRequestId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateApprovalStatus200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createApprrovalRequest1": (workspaceId, type, options: Parameters<ClockifyApi["createApprrovalRequest1"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, type], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/approval-requests/" + __encodePathParam("type", type, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateApprrovalRequest1201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getClients": (workspaceId, options: Parameters<ClockifyApi["getClients"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/clients").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "archived": options?.params?.["archived"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetClients200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createClient": (workspaceId, options: Parameters<ClockifyApi["createClient"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/clients").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateClient201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getClient": (workspaceId, id, options: Parameters<ClockifyApi["getClient"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/clients/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetClient200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateClient": (workspaceId, id, options: Parameters<ClockifyApi["updateClient"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/clients/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "archive-projects": options.params?.["archive-projects"] as any, "mark-tasks-as-done": options.params?.["mark-tasks-as-done"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateClient200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteClient": (workspaceId, id, options: Parameters<ClockifyApi["deleteClient"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/clients/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteClient200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setWorkspaceCostRate": (workspaceId, options: Parameters<ClockifyApi["setWorkspaceCostRate"]>[1]) => __makePathRequest(HttpClientRequest.put, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/cost-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetWorkspaceCostRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "ofWorkspace": (workspaceId, options: Parameters<ClockifyApi["ofWorkspace"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/custom-fields").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "status": options?.params?.["status"] as any, "entity-type": options?.params?.["entity-type"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(OfWorkspace200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "create": (workspaceId, options: Parameters<ClockifyApi["create"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/custom-fields").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "editCustomField": (workspaceId, customFieldId, options: Parameters<ClockifyApi["editCustomField"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, customFieldId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/custom-fields/" + __encodePathParam("customFieldId", customFieldId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(EditCustomField200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "delete": (workspaceId, customFieldId, options: Parameters<ClockifyApi["delete"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, customFieldId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/custom-fields/" + __encodePathParam("customFieldId", customFieldId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getCreatedEntityInfo": (workspaceId, options: Parameters<ClockifyApi["getCreatedEntityInfo"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/entities/created").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "type": options.params["type"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any, "page": options.params["page"] as any, "limit": options.params["limit"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetCreatedEntityInfo200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getDeletedEntityInfo": (workspaceId, options: Parameters<ClockifyApi["getDeletedEntityInfo"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/entities/deleted").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "type": options.params["type"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any, "page": options.params["page"] as any, "limit": options.params["limit"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetDeletedEntityInfo200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getUpdatedEntityInfo": (workspaceId, options: Parameters<ClockifyApi["getUpdatedEntityInfo"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/entities/updated").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "type": options.params["type"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any, "page": options.params["page"] as any, "limit": options.params["limit"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUpdatedEntityInfo200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getExpenses": (workspaceId, options: Parameters<ClockifyApi["getExpenses"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "user-id": options?.params?.["user-id"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetExpenses200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createExpense": (workspaceId, options: Parameters<ClockifyApi["createExpense"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyFormDataRecord(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateExpense201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getCategories": (workspaceId, options: Parameters<ClockifyApi["getCategories"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/categories").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "archived": options?.params?.["archived"] as any, "name": options?.params?.["name"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetCategories200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createExpenseCategory": (workspaceId, options: Parameters<ClockifyApi["createExpenseCategory"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/categories").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateExpenseCategory201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateCategory": (workspaceId, categoryId, options: Parameters<ClockifyApi["updateCategory"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, categoryId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/categories/" + __encodePathParam("categoryId", categoryId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateCategory200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteCategory": (workspaceId, categoryId, options: Parameters<ClockifyApi["deleteCategory"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, categoryId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/categories/" + __encodePathParam("categoryId", categoryId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateExpenseCategoryStatus": (workspaceId, categoryId, options: Parameters<ClockifyApi["updateExpenseCategoryStatus"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, categoryId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/categories/" + __encodePathParam("categoryId", categoryId, "simple", false) + "/status").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateExpenseCategoryStatus200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getExpense": (workspaceId, expenseId, options: Parameters<ClockifyApi["getExpense"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, expenseId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/" + __encodePathParam("expenseId", expenseId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetExpense200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateExpense": (workspaceId, expenseId, options: Parameters<ClockifyApi["updateExpense"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, expenseId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/" + __encodePathParam("expenseId", expenseId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyFormDataRecord(options.payload as any),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateExpense200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteExpense": (workspaceId, expenseId, options: Parameters<ClockifyApi["deleteExpense"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, expenseId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/" + __encodePathParam("expenseId", expenseId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "downloadFile": (workspaceId, expenseId, fileId, options: Parameters<ClockifyApi["downloadFile"]>[3]) => __makePathRequest(HttpClientRequest.get, [workspaceId, expenseId, fileId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/expenses/" + __encodePathParam("expenseId", expenseId, "simple", false) + "/files/" + __encodePathParam("fileId", fileId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getHolidays": (workspaceId, options: Parameters<ClockifyApi["getHolidays"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/holidays").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "assigned-to": options?.params?.["assigned-to"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetHolidays200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createHoliday": (workspaceId, options: Parameters<ClockifyApi["createHoliday"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/holidays").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateHoliday200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getHolidaysInPeriod": (workspaceId, options: Parameters<ClockifyApi["getHolidaysInPeriod"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/holidays/in-period").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "assigned-to": options.params["assigned-to"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetHolidaysInPeriod200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateHoliday": (workspaceId, holidayId, options: Parameters<ClockifyApi["updateHoliday"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, holidayId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/holidays/" + __encodePathParam("holidayId", holidayId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateHoliday200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteHoliday": (workspaceId, holidayId, options: Parameters<ClockifyApi["deleteHoliday"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, holidayId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/holidays/" + __encodePathParam("holidayId", holidayId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteHoliday200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setWorkspaceHourlyRate": (workspaceId, options: Parameters<ClockifyApi["setWorkspaceHourlyRate"]>[1]) => __makePathRequest(HttpClientRequest.put, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/hourly-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetWorkspaceHourlyRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getInvoices": (workspaceId, options: Parameters<ClockifyApi["getInvoices"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "statuses": options?.params?.["statuses"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetInvoices200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createInvoice": (workspaceId, options: Parameters<ClockifyApi["createInvoice"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateInvoice201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getInvoicesInfo": (workspaceId, options: Parameters<ClockifyApi["getInvoicesInfo"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/info").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetInvoicesInfo200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getInvoiceSettings": (workspaceId, options: Parameters<ClockifyApi["getInvoiceSettings"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/settings").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetInvoiceSettings200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateInvoiceSettings": (workspaceId, options: Parameters<ClockifyApi["updateInvoiceSettings"]>[1]) => __makePathRequest(HttpClientRequest.put, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/settings").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["getInvoice"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetInvoice200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["updateInvoice"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateInvoice200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["deleteInvoice"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "duplicateInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["duplicateInvoice"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/duplicate").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DuplicateInvoice201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "exportInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["exportInvoice"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/export").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "userLocale": options.params["userLocale"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addInvoiceItem": (workspaceId, invoiceId, options: Parameters<ClockifyApi["addInvoiceItem"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/items").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(AddInvoiceItem200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "importTimeEntriesAndExpenses": (workspaceId, invoiceId, options: Parameters<ClockifyApi["importTimeEntriesAndExpenses"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/items/import").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(ImportTimeEntriesAndExpenses200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "removeInvoiceItem": (workspaceId, invoiceId, order, options: Parameters<ClockifyApi["removeInvoiceItem"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, invoiceId, order], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/items/" + __encodePathParam("order", order, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(RemoveInvoiceItem200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getPaymentsForInvoice": (workspaceId, invoiceId, options: Parameters<ClockifyApi["getPaymentsForInvoice"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/payments").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPaymentsForInvoice200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createInvoicePayment": (workspaceId, invoiceId, options: Parameters<ClockifyApi["createInvoicePayment"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/payments").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateInvoicePayment201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deletePaymentById": (workspaceId, invoiceId, paymentId, options: Parameters<ClockifyApi["deletePaymentById"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, invoiceId, paymentId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/payments/" + __encodePathParam("paymentId", paymentId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeletePaymentById200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "changeInvoiceStatus": (workspaceId, invoiceId, options: Parameters<ClockifyApi["changeInvoiceStatus"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, invoiceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/invoices/" + __encodePathParam("invoiceId", invoiceId, "simple", false) + "/status").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addLimitedUsers": (workspaceId, options: Parameters<ClockifyApi["addLimitedUsers"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/limited-users").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getMemberProfile": (workspaceId, userId, options: Parameters<ClockifyApi["getMemberProfile"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/member-profile/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetMemberProfile200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateMemberProfileWithAdditionalData": (workspaceId, userId, options: Parameters<ClockifyApi["updateMemberProfileWithAdditionalData"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/member-profile/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateMemberProfileWithAdditionalData200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getProjects": (workspaceId, options: Parameters<ClockifyApi["getProjects"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "strict-name-search": options?.params?.["strict-name-search"] as any, "archived": options?.params?.["archived"] as any, "billable": options?.params?.["billable"] as any, "clients": options?.params?.["clients"] as any, "contains-client": options?.params?.["contains-client"] as any, "client-status": options?.params?.["client-status"] as any, "users": options?.params?.["users"] as any, "contains-user": options?.params?.["contains-user"] as any, "user-status": options?.params?.["user-status"] as any, "is-template": options?.params?.["is-template"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "hydrated": options?.params?.["hydrated"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "access": options?.params?.["access"] as any, "expense-limit": options?.params?.["expense-limit"] as any, "expense-date": options?.params?.["expense-date"] as any, "userGroups": options?.params?.["userGroups"] as any, "contains-group": options?.params?.["contains-group"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetProjects200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createNewProject": (workspaceId, options: Parameters<ClockifyApi["createNewProject"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateNewProject201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createProjectFromTemplate": (workspaceId, options: Parameters<ClockifyApi["createProjectFromTemplate"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/from-template").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateProjectFromTemplate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getProject": (workspaceId, projectId, options: Parameters<ClockifyApi["getProject"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "hydrated": options?.params?.["hydrated"] as any, "custom-field-entity-type": options?.params?.["custom-field-entity-type"] as any, "expense-limit": options?.params?.["expense-limit"] as any, "expense-date": options?.params?.["expense-date"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateProject": (workspaceId, projectId, options: Parameters<ClockifyApi["updateProject"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteProject": (workspaceId, projectId, options: Parameters<ClockifyApi["deleteProject"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getCustomFieldsOfProject": (workspaceId, projectId, options: Parameters<ClockifyApi["getCustomFieldsOfProject"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/custom-fields").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "status": options?.params?.["status"] as any, "entity-type": options?.params?.["entity-type"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetCustomFieldsOfProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "removeDefaultValueOfProject": (workspaceId, projectId, customFieldId, options: Parameters<ClockifyApi["removeDefaultValueOfProject"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, projectId, customFieldId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/custom-fields/" + __encodePathParam("customFieldId", customFieldId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(RemoveDefaultValueOfProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "editProjectCustomFieldDefaultValue": (workspaceId, projectId, customFieldId, options: Parameters<ClockifyApi["editProjectCustomFieldDefaultValue"]>[3]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, projectId, customFieldId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/custom-fields/" + __encodePathParam("customFieldId", customFieldId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(EditProjectCustomFieldDefaultValue200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateEstimate": (workspaceId, projectId, options: Parameters<ClockifyApi["updateEstimate"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/estimate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateEstimate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addUsersToProject": (workspaceId, projectId, options: Parameters<ClockifyApi["addUsersToProject"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/memberships").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateMemberships": (workspaceId, projectId, options: Parameters<ClockifyApi["updateMemberships"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/memberships").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateMemberships200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTasks": (workspaceId, projectId, options: Parameters<ClockifyApi["getTasks"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "strict-name-search": options?.params?.["strict-name-search"] as any, "is-active": options?.params?.["is-active"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTasks200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createTask": (workspaceId, projectId, options: Parameters<ClockifyApi["createTask"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "contains-assignee": options.params?.["contains-assignee"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateTask201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setTaskCostRate": (workspaceId, projectId, id, options: Parameters<ClockifyApi["setTaskCostRate"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks/" + __encodePathParam("id", id, "simple", false) + "/cost-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetTaskCostRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setTaskHourlyRate": (workspaceId, projectId, id, options: Parameters<ClockifyApi["setTaskHourlyRate"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks/" + __encodePathParam("id", id, "simple", false) + "/hourly-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetTaskHourlyRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTask": (workspaceId, projectId, taskId, options: Parameters<ClockifyApi["getTask"]>[3]) => __makePathRequest(HttpClientRequest.get, [workspaceId, projectId, taskId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks/" + __encodePathParam("taskId", taskId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTask200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateTask": (workspaceId, projectId, taskId, options: Parameters<ClockifyApi["updateTask"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId, taskId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks/" + __encodePathParam("taskId", taskId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "contains-assignee": options.params?.["contains-assignee"] as any, "membership-status": options.params?.["membership-status"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateTask200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteTask": (workspaceId, projectId, taskId, options: Parameters<ClockifyApi["deleteTask"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, projectId, taskId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/tasks/" + __encodePathParam("taskId", taskId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteTask200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateIsProjectTemplate": (workspaceId, projectId, options: Parameters<ClockifyApi["updateIsProjectTemplate"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/template").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateIsProjectTemplate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addUsersCostRate": (workspaceId, projectId, userId, options: Parameters<ClockifyApi["addUsersCostRate"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/cost-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(AddUsersCostRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addUsersHourlyRate": (workspaceId, projectId, userId, options: Parameters<ClockifyApi["addUsersHourlyRate"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, projectId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/projects/" + __encodePathParam("projectId", projectId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/hourly-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(AddUsersHourlyRate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getAllAssignments": (workspaceId, options: Parameters<ClockifyApi["getAllAssignments"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/all").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options.params["name"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any, "sort-column": options.params["sort-column"] as any, "sort-order": options.params["sort-order"] as any, "page": options.params["page"] as any, "page-size": options.params["page-size"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAllAssignments200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getProjectTotals": (workspaceId, options: Parameters<ClockifyApi["getProjectTotals"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/projects/totals").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "search": options.params["search"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any, "page": options.params["page"] as any, "page-size": options.params["page-size"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetProjectTotals200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getFilteredProjectTotals": (workspaceId, options: Parameters<ClockifyApi["getFilteredProjectTotals"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/projects/totals").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetFilteredProjectTotals200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getProjectTotalsForSingleProject": (workspaceId, projectId, options: Parameters<ClockifyApi["getProjectTotalsForSingleProject"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, projectId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/projects/totals/" + __encodePathParam("projectId", projectId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "start": options.params["start"] as any, "end": options.params["end"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetProjectTotalsForSingleProject200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "publishAssignments": (workspaceId, options: Parameters<ClockifyApi["publishAssignments"]>[1]) => __makePathRequest(HttpClientRequest.put, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/publish").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createRecurring": (workspaceId, options: Parameters<ClockifyApi["createRecurring"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/recurring").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateRecurring201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteRRecurringAssignment": (workspaceId, assignmentId, options: Parameters<ClockifyApi["deleteRRecurringAssignment"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, assignmentId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/recurring/" + __encodePathParam("assignmentId", assignmentId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "seriesUpdateOption": options?.params?.["seriesUpdateOption"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteRRecurringAssignment200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "editRecurring": (workspaceId, assignmentId, options: Parameters<ClockifyApi["editRecurring"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, assignmentId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/recurring/" + __encodePathParam("assignmentId", assignmentId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(EditRecurring200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "editRecurringPeriod": (workspaceId, assignmentId, options: Parameters<ClockifyApi["editRecurringPeriod"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, assignmentId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/series/" + __encodePathParam("assignmentId", assignmentId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(EditRecurringPeriod200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getUserTotals": (workspaceId, options: Parameters<ClockifyApi["getUserTotals"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/user-filter/totals").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUserTotals200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getUserTotalsForSingleUser": (workspaceId, userId, options: Parameters<ClockifyApi["getUserTotalsForSingleUser"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/users/" + __encodePathParam("userId", userId, "simple", false) + "/totals").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options.params["page"] as any, "page-size": options.params["page-size"] as any, "start": options.params["start"] as any, "end": options.params["end"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUserTotalsForSingleUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "copyAssignment": (workspaceId, assignmentId, options: Parameters<ClockifyApi["copyAssignment"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, assignmentId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/scheduling/assignments/" + __encodePathParam("assignmentId", assignmentId, "simple", false) + "/copy").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CopyAssignment200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTags": (workspaceId, options: Parameters<ClockifyApi["getTags"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/tags").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "strict-name-search": options?.params?.["strict-name-search"] as any, "excluded-ids": options?.params?.["excluded-ids"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "archived": options?.params?.["archived"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTags200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createNewTag": (workspaceId, options: Parameters<ClockifyApi["createNewTag"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/tags").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateNewTag201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTag": (workspaceId, id, options: Parameters<ClockifyApi["getTag"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/tags/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTag200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateTag": (workspaceId, id, options: Parameters<ClockifyApi["updateTag"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/tags/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateTag200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteTag": (workspaceId, id, options: Parameters<ClockifyApi["deleteTag"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/tags/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteTag200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTemplates": (workspaceId, options: Parameters<ClockifyApi["getTemplates"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/templates").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "name": options?.params?.["name"] as any, "cleansed": options?.params?.["cleansed"] as any, "hydrated": options?.params?.["hydrated"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTemplates200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createMany": (workspaceId, options: Parameters<ClockifyApi["createMany"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/templates").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateMany200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTemplate": (workspaceId, templateId, options: Parameters<ClockifyApi["getTemplate"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, templateId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/templates/" + __encodePathParam("templateId", templateId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "cleansed": options?.params?.["cleansed"] as any, "hydrated": options?.params?.["hydrated"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTemplate200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "delete1": (workspaceId, templateId, options: Parameters<ClockifyApi["delete1"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, templateId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/templates/" + __encodePathParam("templateId", templateId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Delete1200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "update": (workspaceId, templateId, options: Parameters<ClockifyApi["update"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, templateId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/templates/" + __encodePathParam("templateId", templateId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(Update200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createTimeEntry": (workspaceId, options: Parameters<ClockifyApi["createTimeEntry"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateTimeEntry201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getMultipleTimeEntries": (workspaceId, options: Parameters<ClockifyApi["getMultipleTimeEntries"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/batch").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetMultipleTimeEntries200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateInvoicedStatus": (workspaceId, options: Parameters<ClockifyApi["updateInvoicedStatus"]>[1]) => __makePathRequest(HttpClientRequest.patch, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/invoiced").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getInProgressTimeEntries": (workspaceId, options: Parameters<ClockifyApi["getInProgressTimeEntries"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/status/in-progress").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTimeEntry": (workspaceId, id, options: Parameters<ClockifyApi["getTimeEntry"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "hydrated": options?.params?.["hydrated"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTimeEntry200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateTimeEntry": (workspaceId, id, options: Parameters<ClockifyApi["updateTimeEntry"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateTimeEntry200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteTimeEntry": (workspaceId, id, options: Parameters<ClockifyApi["deleteTimeEntry"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-entries/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createBalanceAssignment": (workspaceId, options: Parameters<ClockifyApi["createBalanceAssignment"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/assignment").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "201": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getBalanceAssignmentsForUserAndPolicy": (workspaceId, userId, policyId, options: Parameters<ClockifyApi["getBalanceAssignmentsForUserAndPolicy"]>[3]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/assignment/user/" + __encodePathParam("userId", userId, "simple", false) + "/policy/" + __encodePathParam("policyId", policyId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateBalanceAssignment": (workspaceId, balanceAssignmentId, userId, policyId, options: Parameters<ClockifyApi["updateBalanceAssignment"]>[4]) => __makePathRequest(HttpClientRequest.put, [workspaceId, balanceAssignmentId, userId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/assignment/" + __encodePathParam("balanceAssignmentId", balanceAssignmentId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/policy/" + __encodePathParam("policyId", policyId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteBalanceAssignment": (workspaceId, balanceAssignmentId, userId, policyId, options: Parameters<ClockifyApi["deleteBalanceAssignment"]>[4]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, balanceAssignmentId, userId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/assignment/" + __encodePathParam("balanceAssignmentId", balanceAssignmentId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/policy/" + __encodePathParam("policyId", policyId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getBalancesForPolicy": (workspaceId, policyId, options: Parameters<ClockifyApi["getBalancesForPolicy"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/policy/" + __encodePathParam("policyId", policyId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "sort": options?.params?.["sort"] as any, "sort-order": options?.params?.["sort-order"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateBalance": (workspaceId, policyId, options: Parameters<ClockifyApi["updateBalance"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/policy/" + __encodePathParam("policyId", policyId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getBalancesForUser": (workspaceId, userId, options: Parameters<ClockifyApi["getBalancesForUser"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/balance/user/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "sort": options?.params?.["sort"] as any, "sort-order": options?.params?.["sort-order"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "findPoliciesForWorkspace": (workspaceId, options: Parameters<ClockifyApi["findPoliciesForWorkspace"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "name": options?.params?.["name"] as any, "status": options?.params?.["status"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(FindPoliciesForWorkspace200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createPolicy": (workspaceId, options: Parameters<ClockifyApi["createPolicy"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreatePolicy201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getPolicy": (workspaceId, id, options: Parameters<ClockifyApi["getPolicy"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetPolicy200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updatePolicy": (workspaceId, id, options: Parameters<ClockifyApi["updatePolicy"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdatePolicy200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deletePolicy": (workspaceId, id, options: Parameters<ClockifyApi["deletePolicy"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updatePolicyStatus": (workspaceId, id, options: Parameters<ClockifyApi["updatePolicyStatus"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdatePolicyStatus200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createTimeOffRequest": (workspaceId, policyId, options: Parameters<ClockifyApi["createTimeOffRequest"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, policyId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("policyId", policyId, "simple", false) + "/requests").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateTimeOffRequest200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteTimeOffRequest": (workspaceId, policyId, requestId, options: Parameters<ClockifyApi["deleteTimeOffRequest"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, policyId, requestId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("policyId", policyId, "simple", false) + "/requests/" + __encodePathParam("requestId", requestId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options?.params?.["timeViewMode"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteTimeOffRequest200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "changeTimeOffRequestStatus": (workspaceId, policyId, requestId, options: Parameters<ClockifyApi["changeTimeOffRequestStatus"]>[3]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, policyId, requestId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("policyId", policyId, "simple", false) + "/requests/" + __encodePathParam("requestId", requestId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(ChangeTimeOffRequestStatus200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createTimeOffRequestForOther": (workspaceId, policyId, userId, options: Parameters<ClockifyApi["createTimeOffRequestForOther"]>[3]) => __makePathRequest(HttpClientRequest.post, [workspaceId, policyId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/policies/" + __encodePathParam("policyId", policyId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/requests").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateTimeOffRequestForOther200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTimeOffRequest": (workspaceId, options: Parameters<ClockifyApi["getTimeOffRequest"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/time-off/requests").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTimeOffRequest200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getUserGroups": (workspaceId, options: Parameters<ClockifyApi["getUserGroups"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "project-id": options?.params?.["project-id"] as any, "name": options?.params?.["name"] as any, "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "includeTeamManagers": options?.params?.["includeTeamManagers"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUserGroups200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createUserGroup": (workspaceId, options: Parameters<ClockifyApi["createUserGroup"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateUserGroup201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateUserGroup": (workspaceId, id, options: Parameters<ClockifyApi["updateUserGroup"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateUserGroup200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteUserGroup": (workspaceId, id, options: Parameters<ClockifyApi["deleteUserGroup"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteUserGroup200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addUser": (workspaceId, userGroupId, options: Parameters<ClockifyApi["addUser"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userGroupId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups/" + __encodePathParam("userGroupId", userGroupId, "simple", false) + "/users").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(AddUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteUser": (workspaceId, userGroupId, userId, options: Parameters<ClockifyApi["deleteUser"]>[3]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, userGroupId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user-groups/" + __encodePathParam("userGroupId", userGroupId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getTimeEntries": (workspaceId, userId, options: Parameters<ClockifyApi["getTimeEntries"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "description": options?.params?.["description"] as any, "start": options?.params?.["start"] as any, "end": options?.params?.["end"] as any, "project": options?.params?.["project"] as any, "task": options?.params?.["task"] as any, "tags": options?.params?.["tags"] as any, "project-required": options?.params?.["project-required"] as any, "task-required": options?.params?.["task-required"] as any, "hydrated": options?.params?.["hydrated"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any, "in-progress": options?.params?.["in-progress"] as any, "get-week-before": options?.params?.["get-week-before"] as any, "timeViewMode": options?.params?.["timeViewMode"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetTimeEntries200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "replaceMany": (workspaceId, userId, options: Parameters<ClockifyApi["replaceMany"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "hydrated": options.params?.["hydrated"] as any, "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(ReplaceMany200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createForOthers": (workspaceId, userId, options: Parameters<ClockifyApi["createForOthers"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "from-entry": options.params?.["from-entry"] as any, "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateForOthers201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteMany": (workspaceId, userId, options: Parameters<ClockifyApi["deleteMany"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "time-entry-ids": options.params["time-entry-ids"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DeleteMany200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "stopRunningTimeEntry": (workspaceId, userId, options: Parameters<ClockifyApi["stopRunningTimeEntry"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(StopRunningTimeEntry200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "duplicateTimeEntry": (workspaceId, userId, id, options: Parameters<ClockifyApi["duplicateTimeEntry"]>[3]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/user/" + __encodePathParam("userId", userId, "simple", false) + "/time-entries/" + __encodePathParam("id", id, "simple", false) + "/duplicate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options?.params?.["timeViewMode"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(DuplicateTimeEntry201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getUsersOfWorkspace": (workspaceId, options: Parameters<ClockifyApi["getUsersOfWorkspace"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "email": options.params["email"] as any, "project-id": options.params["project-id"] as any, "status": options.params["status"] as any, "account-statuses": options.params["account-statuses"] as any, "name": options.params["name"] as any, "sort-column": options.params["sort-column"] as any, "sort-order": options.params["sort-order"] as any, "page": options.params["page"] as any, "page-size": options.params["page-size"] as any, "memberships": options.params["memberships"] as any, "include-roles": options.params["include-roles"] as any }),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetUsersOfWorkspace200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "addUsers": (workspaceId, options: Parameters<ClockifyApi["addUsers"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "send-email": options.params["send-email"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(AddUsers200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "filterUsersOfWorkspace": (workspaceId, options: Parameters<ClockifyApi["filterUsersOfWorkspace"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/info").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(FilterUsersOfWorkspace200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateUserStatus": (workspaceId, userId, options: Parameters<ClockifyApi["updateUserStatus"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateUserStatus200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "removeMember": (workspaceId, userId, options: Parameters<ClockifyApi["removeMember"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(RemoveMember200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setCostRateForUser": (workspaceId, userId, options: Parameters<ClockifyApi["setCostRateForUser"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/cost-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetCostRateForUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "upsertUserCustomFieldValue": (workspaceId, userId, customFieldId, options: Parameters<ClockifyApi["upsertUserCustomFieldValue"]>[3]) => __makePathRequest(HttpClientRequest.put, [workspaceId, userId, customFieldId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/custom-field/" + __encodePathParam("customFieldId", customFieldId, "simple", false) + "/value").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpsertUserCustomFieldValue201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "setHourlyRateForUser": (workspaceId, userId, options: Parameters<ClockifyApi["setHourlyRateForUser"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/hourly-rate").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(SetHourlyRateForUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getManagersOfUser": (workspaceId, userId, options: Parameters<ClockifyApi["getManagersOfUser"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/managers").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "sort-column": options?.params?.["sort-column"] as any, "sort-order": options?.params?.["sort-order"] as any, "page": options?.params?.["page"] as any, "page-size": options?.params?.["page-size"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetManagersOfUser200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createUserRole": (workspaceId, userId, options: Parameters<ClockifyApi["createUserRole"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/roles").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateUserRole201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteUserRole": (workspaceId, userId, options: Parameters<ClockifyApi["deleteUserRole"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, userId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/users/" + __encodePathParam("userId", userId, "simple", false) + "/roles").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getWebhooks": (workspaceId, options: Parameters<ClockifyApi["getWebhooks"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "type": options?.params?.["type"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetWebhooks200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "createWebhook": (workspaceId, options: Parameters<ClockifyApi["createWebhook"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(CreateWebhook201),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getWebhook": (workspaceId, webhookId, options: Parameters<ClockifyApi["getWebhook"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetWebhook200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateWebhook": (workspaceId, webhookId, options: Parameters<ClockifyApi["updateWebhook"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(UpdateWebhook200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteWebhook": (workspaceId, webhookId, options: Parameters<ClockifyApi["deleteWebhook"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "200": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getLogsForWebhook": (workspaceId, webhookId, options: Parameters<ClockifyApi["getLogsForWebhook"]>[2]) => __makePathRequest(HttpClientRequest.post, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "/logs").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options.params?.["page"] as any, "size": options.params?.["size"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetLogsForWebhook200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getWebhookEventStatusesWithLatestLog": (workspaceId, webhookId, options: Parameters<ClockifyApi["getWebhookEventStatusesWithLatestLog"]>[2]) => __makePathRequest(HttpClientRequest.get, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "/statuses").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "size": options?.params?.["size"] as any, "statuses": options?.params?.["statuses"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetWebhookEventStatusesWithLatestLog200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateNewToken": (workspaceId, webhookId, options: Parameters<ClockifyApi["generateNewToken"]>[2]) => __makePathRequest(HttpClientRequest.patch, [workspaceId, webhookId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/webhooks/" + __encodePathParam("webhookId", webhookId, "simple", false) + "/token").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GenerateNewToken200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateSharedReportV1": (id, options: Parameters<ClockifyApi["generateSharedReportV1"]>[1]) => __makePathRequest(HttpClientRequest.get, [id], () => "/v1/shared-reports/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "dateRangeStart": options?.params?.["dateRangeStart"] as any, "dateRangeEnd": options?.params?.["dateRangeEnd"] as any, "sortOrder": options?.params?.["sortOrder"] as any, "sortColumn": options?.params?.["sortColumn"] as any, "exportType": options?.params?.["exportType"] as any, "page": options?.params?.["page"] as any, "pageSize": options?.params?.["pageSize"] as any, "timeViewMode": options?.params?.["timeViewMode"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateAttendanceReport": (workspaceId, options: Parameters<ClockifyApi["generateAttendanceReport"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/reports/attendance").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateDetailedReport": (workspaceId, options: Parameters<ClockifyApi["generateDetailedReport"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/reports/detailed").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateDetailedReportV1": (workspaceId, options: Parameters<ClockifyApi["generateDetailedReportV1"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/reports/expenses/detailed").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GenerateDetailedReportV1200),
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateSummaryReport": (workspaceId, options: Parameters<ClockifyApi["generateSummaryReport"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/reports/summary").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "generateWeeklyReport": (workspaceId, options: Parameters<ClockifyApi["generateWeeklyReport"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/reports/weekly").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "timeViewMode": options.params?.["timeViewMode"] as any }),
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getSharedReportsV1": (workspaceId, options: Parameters<ClockifyApi["getSharedReportsV1"]>[1]) => __makePathRequest(HttpClientRequest.get, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/shared-reports").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.setUrlParams({ "page": options?.params?.["page"] as any, "pageSize": options?.params?.["pageSize"] as any, "sharedReportsFilter": options?.params?.["sharedReportsFilter"] as any }),
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "saveSharedReportV1": (workspaceId, options: Parameters<ClockifyApi["saveSharedReportV1"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/shared-reports").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "updateSharedReportV1": (workspaceId, id, options: Parameters<ClockifyApi["updateSharedReportV1"]>[2]) => __makePathRequest(HttpClientRequest.put, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/shared-reports/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      orElse: unexpectedStatus
    }))
    ))
  ),
    "deleteSharedReportV1": (workspaceId, id, options: Parameters<ClockifyApi["deleteSharedReportV1"]>[2]) => __makePathRequest(HttpClientRequest.delete, [workspaceId, id], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/shared-reports/" + __encodePathParam("id", id, "simple", false) + "").pipe(
    Effect.flatMap((request) => request.pipe(
      withResponse(options?.config)(HttpClientResponse.matchStatus({
      "204": () => Effect.void,
      orElse: unexpectedStatus
    }))
    ))
  ),
    "getAuditLogs": (workspaceId, options: Parameters<ClockifyApi["getAuditLogs"]>[1]) => __makePathRequest(HttpClientRequest.post, [workspaceId], () => "/v1/workspaces/" + __encodePathParam("workspaceId", workspaceId, "simple", false) + "/audit-log").pipe(
    Effect.flatMap((request) => request.pipe(
      HttpClientRequest.bodyJsonUnsafe(options.payload),
      withResponse(options.config)(HttpClientResponse.matchStatus({
      "2xx": decodeSuccess(GetAuditLogs200),
      orElse: unexpectedStatus
    }))
    ))
  )
  }
}

export interface ClockifyApi<E = HttpClientError.HttpClientError, R = never> {
  readonly httpClient: HttpClient.HttpClient.With<E, R>
  /**
* Add a photo
*/
readonly "uploadImage": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof UploadImageRequestFormData.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UploadImage200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof UploadImageRequestFormData.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UploadImage200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get currently logged-in user's info
*/
readonly "getLoggedUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetLoggedUserParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetLoggedUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetLoggedUserParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetLoggedUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all my workspaces
*/
readonly "getWorkspacesOfUser": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetWorkspacesOfUserParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetWorkspacesOfUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly params?: typeof GetWorkspacesOfUserParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetWorkspacesOfUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a workspace
*/
readonly "createWorkspace": {
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof CreateWorkspaceRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateWorkspace201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(options: { readonly payload: typeof CreateWorkspaceRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateWorkspace201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get workspace info
*/
readonly "getWorkspaceOfUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWorkspaceOfUserPathParams.Encoded)["workspaceId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetWorkspaceOfUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWorkspaceOfUserPathParams.Encoded)["workspaceId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetWorkspaceOfUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all webhooks for addon on a workspace
*/
readonly "getAddonWebhooks": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAddonWebhooksPathParams.Encoded)["workspaceId"], addonId: (typeof GetAddonWebhooksPathParams.Encoded)["addonId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAddonWebhooks200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAddonWebhooksPathParams.Encoded)["workspaceId"], addonId: (typeof GetAddonWebhooksPathParams.Encoded)["addonId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetAddonWebhooks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get approval requests
*/
readonly "getApprovalRequests": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetApprovalRequestsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetApprovalRequestsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetApprovalRequests200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetApprovalRequestsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetApprovalRequestsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetApprovalRequests200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Submit approval request
*/
readonly "createApprrovalRequest": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprrovalRequestPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof CreateApprrovalRequestParams.Encoded | undefined; readonly payload: typeof CreateApprrovalRequestRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateApprrovalRequest201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprrovalRequestPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof CreateApprrovalRequestParams.Encoded | undefined; readonly payload: typeof CreateApprrovalRequestRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateApprrovalRequest201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Submit non pending/approved entries/expenses for approval to an existing approval request
*/
readonly "resubmitApprovalRequest": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ResubmitApprovalRequestPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof ResubmitApprovalRequestParams.Encoded | undefined; readonly payload: typeof ResubmitApprovalRequestRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ResubmitApprovalRequestPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof ResubmitApprovalRequestParams.Encoded | undefined; readonly payload: typeof ResubmitApprovalRequestRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Submit approval request for user
*/
readonly "createApprovalForOtherDeprecated": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprovalForOtherDeprecatedPathParams.Encoded)["workspaceId"], userId: (typeof CreateApprovalForOtherDeprecatedPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateApprovalForOtherDeprecatedParams.Encoded | undefined; readonly payload: typeof CreateApprovalForOtherDeprecatedRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateApprovalForOtherDeprecated201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprovalForOtherDeprecatedPathParams.Encoded)["workspaceId"], userId: (typeof CreateApprovalForOtherDeprecatedPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateApprovalForOtherDeprecatedParams.Encoded | undefined; readonly payload: typeof CreateApprovalForOtherDeprecatedRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateApprovalForOtherDeprecated201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Re-submit rejected/withdrawn entries/expenses for an approval of a user
*/
readonly "resubmitApprovalRequestForOther": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ResubmitApprovalRequestForOtherPathParams.Encoded)["workspaceId"], userId: (typeof ResubmitApprovalRequestForOtherPathParams.Encoded)["userId"], options: { readonly params?: typeof ResubmitApprovalRequestForOtherParams.Encoded | undefined; readonly payload: typeof ResubmitApprovalRequestForOtherRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ResubmitApprovalRequestForOtherPathParams.Encoded)["workspaceId"], userId: (typeof ResubmitApprovalRequestForOtherPathParams.Encoded)["userId"], options: { readonly params?: typeof ResubmitApprovalRequestForOtherParams.Encoded | undefined; readonly payload: typeof ResubmitApprovalRequestForOtherRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Submit approval request for user with type
*/
readonly "createApprovalForOtherWithType": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["workspaceId"], userId: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["userId"], type: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["type"], options: { readonly params?: typeof CreateApprovalForOtherWithTypeParams.Encoded | undefined; readonly payload: typeof CreateApprovalForOtherWithTypeRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateApprovalForOtherWithType201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["workspaceId"], userId: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["userId"], type: (typeof CreateApprovalForOtherWithTypePathParams.Encoded)["type"], options: { readonly params?: typeof CreateApprovalForOtherWithTypeParams.Encoded | undefined; readonly payload: typeof CreateApprovalForOtherWithTypeRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateApprovalForOtherWithType201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update an approval request
*/
readonly "updateApprovalStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateApprovalStatusPathParams.Encoded)["workspaceId"], approvalRequestId: (typeof UpdateApprovalStatusPathParams.Encoded)["approvalRequestId"], options: { readonly payload: typeof UpdateApprovalStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateApprovalStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateApprovalStatusPathParams.Encoded)["workspaceId"], approvalRequestId: (typeof UpdateApprovalStatusPathParams.Encoded)["approvalRequestId"], options: { readonly payload: typeof UpdateApprovalStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateApprovalStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Submit approval request with type
*/
readonly "createApprrovalRequest1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprrovalRequest1PathParams.Encoded)["workspaceId"], type: (typeof CreateApprrovalRequest1PathParams.Encoded)["type"], options: { readonly params?: typeof CreateApprrovalRequest1Params.Encoded | undefined; readonly payload: typeof CreateApprrovalRequest1RequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateApprrovalRequest1201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateApprrovalRequest1PathParams.Encoded)["workspaceId"], type: (typeof CreateApprrovalRequest1PathParams.Encoded)["type"], options: { readonly params?: typeof CreateApprrovalRequest1Params.Encoded | undefined; readonly payload: typeof CreateApprrovalRequest1RequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateApprrovalRequest1201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find clients on a workspace
*
* Users who can't manage projects and clients get only clients of projects they can see. If they see no projects, the response is empty and the total count is 0.
*/
readonly "getClients": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetClientsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetClientsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetClients200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetClientsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetClientsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetClients200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new client
*/
readonly "createClient": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateClientPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateClientRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateClient201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateClientPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateClientRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateClient201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a client by ID
*/
readonly "getClient": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetClientPathParams.Encoded)["workspaceId"], id: (typeof GetClientPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetClient200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetClientPathParams.Encoded)["workspaceId"], id: (typeof GetClientPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetClient200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a client
*
* Requires the 'Create projects and clients' permission. Only admins can archive or restore a client and its projects.
*/
readonly "updateClient": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateClientPathParams.Encoded)["workspaceId"], id: (typeof UpdateClientPathParams.Encoded)["id"], options: { readonly params?: typeof UpdateClientParams.Encoded | undefined; readonly payload: typeof UpdateClientRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateClient200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateClientPathParams.Encoded)["workspaceId"], id: (typeof UpdateClientPathParams.Encoded)["id"], options: { readonly params?: typeof UpdateClientParams.Encoded | undefined; readonly payload: typeof UpdateClientRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateClient200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a client
*/
readonly "deleteClient": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteClientPathParams.Encoded)["workspaceId"], id: (typeof DeleteClientPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteClient200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteClientPathParams.Encoded)["workspaceId"], id: (typeof DeleteClientPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteClient200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update workspace cost rate
*/
readonly "setWorkspaceCostRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetWorkspaceCostRatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SetWorkspaceCostRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetWorkspaceCostRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetWorkspaceCostRatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SetWorkspaceCostRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetWorkspaceCostRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get custom fields on a workspace
*/
readonly "ofWorkspace": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof OfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params?: typeof OfWorkspaceParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<OfWorkspace200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof OfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params?: typeof OfWorkspaceParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<OfWorkspace200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create custom fields on a workspace
*/
readonly "create": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update custom field on workspace
*/
readonly "editCustomField": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditCustomFieldPathParams.Encoded)["workspaceId"], customFieldId: (typeof EditCustomFieldPathParams.Encoded)["customFieldId"], options: { readonly payload: typeof EditCustomFieldRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<EditCustomField200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditCustomFieldPathParams.Encoded)["workspaceId"], customFieldId: (typeof EditCustomFieldPathParams.Encoded)["customFieldId"], options: { readonly payload: typeof EditCustomFieldRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<EditCustomField200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a custom field
*/
readonly "delete": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePathParams.Encoded)["workspaceId"], customFieldId: (typeof DeletePathParams.Encoded)["customFieldId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePathParams.Encoded)["workspaceId"], customFieldId: (typeof DeletePathParams.Encoded)["customFieldId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Created entities (Experimental)
*
* Retrieves records from the database collection that were created within a specified date range.
* The date range is determined by two parameters: start and end.
*/
readonly "getCreatedEntityInfo": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCreatedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetCreatedEntityInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetCreatedEntityInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCreatedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetCreatedEntityInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetCreatedEntityInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deleted entities (Experimental)
*
* Retrieves a list of record(s) that were deleted within a specified date range.
* The date range is determined by the two parameters start and end.
*
* > ### 💡 Note
* > Deleted entities will be updated and reflected in this endpoint approximately one minute after the deletion occurs. Also, entities that are created and deleted within the request date range will not appear in the /deleted endpoint.
*/
readonly "getDeletedEntityInfo": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetDeletedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetDeletedEntityInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetDeletedEntityInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetDeletedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetDeletedEntityInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetDeletedEntityInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Updated entities (Experimental)
*
* Retrieves records that were updated within the specified date range.
* The date range is determined by the two parameters: start and end.
*
* > ### 💡 Note
* > If an entity is both created and updated within the requested date range, it will be excluded from the /updated endpoint results.
*/
readonly "getUpdatedEntityInfo": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUpdatedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetUpdatedEntityInfoParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUpdatedEntityInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUpdatedEntityInfoPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetUpdatedEntityInfoParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetUpdatedEntityInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all expenses on a workspace
*/
readonly "getExpenses": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetExpensesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetExpensesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetExpenses200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetExpensesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetExpensesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetExpenses200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create an expense
*/
readonly "createExpense": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateExpensePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateExpenseRequestFormData.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateExpense201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateExpensePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateExpenseRequestFormData.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateExpense201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all expense categories
*/
readonly "getCategories": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCategoriesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetCategoriesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetCategories200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCategoriesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetCategoriesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetCategories200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add an expense category
*/
readonly "createExpenseCategory": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateExpenseCategoryPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateExpenseCategoryRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateExpenseCategory201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateExpenseCategoryPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateExpenseCategoryRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateExpenseCategory201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update an expense category
*/
readonly "updateCategory": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateCategoryPathParams.Encoded)["workspaceId"], categoryId: (typeof UpdateCategoryPathParams.Encoded)["categoryId"], options: { readonly payload: typeof UpdateCategoryRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateCategory200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateCategoryPathParams.Encoded)["workspaceId"], categoryId: (typeof UpdateCategoryPathParams.Encoded)["categoryId"], options: { readonly payload: typeof UpdateCategoryRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateCategory200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete an expense category
*/
readonly "deleteCategory": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteCategoryPathParams.Encoded)["workspaceId"], categoryId: (typeof DeleteCategoryPathParams.Encoded)["categoryId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteCategoryPathParams.Encoded)["workspaceId"], categoryId: (typeof DeleteCategoryPathParams.Encoded)["categoryId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Archive an expense category
*/
readonly "updateExpenseCategoryStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateExpenseCategoryStatusPathParams.Encoded)["workspaceId"], categoryId: (typeof UpdateExpenseCategoryStatusPathParams.Encoded)["categoryId"], options: { readonly payload: typeof UpdateExpenseCategoryStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateExpenseCategoryStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateExpenseCategoryStatusPathParams.Encoded)["workspaceId"], categoryId: (typeof UpdateExpenseCategoryStatusPathParams.Encoded)["categoryId"], options: { readonly payload: typeof UpdateExpenseCategoryStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateExpenseCategoryStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get an expense by ID
*/
readonly "getExpense": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof GetExpensePathParams.Encoded)["expenseId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetExpense200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof GetExpensePathParams.Encoded)["expenseId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetExpense200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update an expense
*/
readonly "updateExpense": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof UpdateExpensePathParams.Encoded)["expenseId"], options: { readonly payload: typeof UpdateExpenseRequestFormData.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateExpense200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof UpdateExpensePathParams.Encoded)["expenseId"], options: { readonly payload: typeof UpdateExpenseRequestFormData.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateExpense200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete an expense
*/
readonly "deleteExpense": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof DeleteExpensePathParams.Encoded)["expenseId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteExpensePathParams.Encoded)["workspaceId"], expenseId: (typeof DeleteExpensePathParams.Encoded)["expenseId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Download a receipt
*/
readonly "downloadFile": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DownloadFilePathParams.Encoded)["workspaceId"], expenseId: (typeof DownloadFilePathParams.Encoded)["expenseId"], fileId: (typeof DownloadFilePathParams.Encoded)["fileId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DownloadFilePathParams.Encoded)["workspaceId"], expenseId: (typeof DownloadFilePathParams.Encoded)["expenseId"], fileId: (typeof DownloadFilePathParams.Encoded)["fileId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get holidays on a workspace
*/
readonly "getHolidays": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetHolidaysPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetHolidaysParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetHolidays200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetHolidaysPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetHolidaysParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetHolidays200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a holiday
*/
readonly "createHoliday": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateHolidayPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateHolidayRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateHoliday200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateHolidayPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateHolidayRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateHoliday200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get holidays in a specific period
*/
readonly "getHolidaysInPeriod": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetHolidaysInPeriodPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetHolidaysInPeriodParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetHolidaysInPeriod200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetHolidaysInPeriodPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetHolidaysInPeriodParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetHolidaysInPeriod200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a holiday
*/
readonly "updateHoliday": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateHolidayPathParams.Encoded)["workspaceId"], holidayId: (typeof UpdateHolidayPathParams.Encoded)["holidayId"], options: { readonly payload: typeof UpdateHolidayRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateHoliday200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateHolidayPathParams.Encoded)["workspaceId"], holidayId: (typeof UpdateHolidayPathParams.Encoded)["holidayId"], options: { readonly payload: typeof UpdateHolidayRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateHoliday200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a holiday
*/
readonly "deleteHoliday": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteHolidayPathParams.Encoded)["workspaceId"], holidayId: (typeof DeleteHolidayPathParams.Encoded)["holidayId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteHoliday200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteHolidayPathParams.Encoded)["workspaceId"], holidayId: (typeof DeleteHolidayPathParams.Encoded)["holidayId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteHoliday200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update workspace billable rate
*/
readonly "setWorkspaceHourlyRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetWorkspaceHourlyRatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SetWorkspaceHourlyRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetWorkspaceHourlyRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetWorkspaceHourlyRatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SetWorkspaceHourlyRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetWorkspaceHourlyRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all invoices on a workspace
*/
readonly "getInvoices": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetInvoicesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetInvoices200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetInvoicesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetInvoices200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add an invoice
*/
readonly "createInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateInvoicePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateInvoiceRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateInvoice201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateInvoicePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateInvoiceRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateInvoice201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Filter out invoices
*/
readonly "getInvoicesInfo": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicesInfoPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetInvoicesInfoRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetInvoicesInfo200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicesInfoPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetInvoicesInfoRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetInvoicesInfo200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get invoice settings
*/
readonly "getInvoiceSettings": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoiceSettingsPathParams.Encoded)["workspaceId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetInvoiceSettings200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoiceSettingsPathParams.Encoded)["workspaceId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetInvoiceSettings200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Change invoice settings
*
* To update settings, first perform a `GET` request to ``/v1/workspaces/{workspaceId}/invoices/settings`` to retrieve the object's current state. Next, modify only the specific fields you wish to change while leaving the rest of the structure intact. Finally, send that modified payload back to the server using a PUT request to overwrite and update the resource.
*
* Important: You must echo back the full payload returned by the initial `GET` request; Because PUT replaces the entire resource, any omitted fields will be overwritten with default values or cleared entirely.
*/
readonly "updateInvoiceSettings": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoiceSettingsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof UpdateInvoiceSettingsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoiceSettingsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof UpdateInvoiceSettingsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get an invoice by ID
*/
readonly "getInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof GetInvoicePathParams.Encoded)["invoiceId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetInvoice200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof GetInvoicePathParams.Encoded)["invoiceId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetInvoice200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update an invoice
*/
readonly "updateInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof UpdateInvoicePathParams.Encoded)["invoiceId"], options: { readonly payload: typeof UpdateInvoiceRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateInvoice200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof UpdateInvoicePathParams.Encoded)["invoiceId"], options: { readonly payload: typeof UpdateInvoiceRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateInvoice200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete an invoice
*/
readonly "deleteInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof DeleteInvoicePathParams.Encoded)["invoiceId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof DeleteInvoicePathParams.Encoded)["invoiceId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Duplicate an invoice
*/
readonly "duplicateInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DuplicateInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof DuplicateInvoicePathParams.Encoded)["invoiceId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DuplicateInvoice201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DuplicateInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof DuplicateInvoicePathParams.Encoded)["invoiceId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DuplicateInvoice201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Export an invoice
*/
readonly "exportInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ExportInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof ExportInvoicePathParams.Encoded)["invoiceId"], options: { readonly params: typeof ExportInvoiceParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ExportInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof ExportInvoicePathParams.Encoded)["invoiceId"], options: { readonly params: typeof ExportInvoiceParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add item to an invoice
*/
readonly "addInvoiceItem": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddInvoiceItemPathParams.Encoded)["workspaceId"], invoiceId: (typeof AddInvoiceItemPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof AddInvoiceItemRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<AddInvoiceItem200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddInvoiceItemPathParams.Encoded)["workspaceId"], invoiceId: (typeof AddInvoiceItemPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof AddInvoiceItemRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<AddInvoiceItem200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Import time entries and expenses to an invoice
*/
readonly "importTimeEntriesAndExpenses": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ImportTimeEntriesAndExpensesPathParams.Encoded)["workspaceId"], invoiceId: (typeof ImportTimeEntriesAndExpensesPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof ImportTimeEntriesAndExpensesRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<ImportTimeEntriesAndExpenses200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ImportTimeEntriesAndExpensesPathParams.Encoded)["workspaceId"], invoiceId: (typeof ImportTimeEntriesAndExpensesPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof ImportTimeEntriesAndExpensesRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<ImportTimeEntriesAndExpenses200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete item from an invoice
*/
readonly "removeInvoiceItem": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveInvoiceItemPathParams.Encoded)["workspaceId"], invoiceId: (typeof RemoveInvoiceItemPathParams.Encoded)["invoiceId"], order: (typeof RemoveInvoiceItemPathParams.Encoded)["order"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<RemoveInvoiceItem200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveInvoiceItemPathParams.Encoded)["workspaceId"], invoiceId: (typeof RemoveInvoiceItemPathParams.Encoded)["invoiceId"], order: (typeof RemoveInvoiceItemPathParams.Encoded)["order"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<RemoveInvoiceItem200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get payments for an invoice
*/
readonly "getPaymentsForInvoice": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetPaymentsForInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof GetPaymentsForInvoicePathParams.Encoded)["invoiceId"], options: { readonly params?: typeof GetPaymentsForInvoiceParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPaymentsForInvoice200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetPaymentsForInvoicePathParams.Encoded)["workspaceId"], invoiceId: (typeof GetPaymentsForInvoicePathParams.Encoded)["invoiceId"], options: { readonly params?: typeof GetPaymentsForInvoiceParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPaymentsForInvoice200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add payment to an invoice
*/
readonly "createInvoicePayment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateInvoicePaymentPathParams.Encoded)["workspaceId"], invoiceId: (typeof CreateInvoicePaymentPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof CreateInvoicePaymentRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateInvoicePayment201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateInvoicePaymentPathParams.Encoded)["workspaceId"], invoiceId: (typeof CreateInvoicePaymentPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof CreateInvoicePaymentRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateInvoicePayment201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete payment from an invoice
*/
readonly "deletePaymentById": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePaymentByIdPathParams.Encoded)["workspaceId"], invoiceId: (typeof DeletePaymentByIdPathParams.Encoded)["invoiceId"], paymentId: (typeof DeletePaymentByIdPathParams.Encoded)["paymentId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeletePaymentById200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePaymentByIdPathParams.Encoded)["workspaceId"], invoiceId: (typeof DeletePaymentByIdPathParams.Encoded)["invoiceId"], paymentId: (typeof DeletePaymentByIdPathParams.Encoded)["paymentId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeletePaymentById200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Change an invoice status
*/
readonly "changeInvoiceStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ChangeInvoiceStatusPathParams.Encoded)["workspaceId"], invoiceId: (typeof ChangeInvoiceStatusPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof ChangeInvoiceStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ChangeInvoiceStatusPathParams.Encoded)["workspaceId"], invoiceId: (typeof ChangeInvoiceStatusPathParams.Encoded)["invoiceId"], options: { readonly payload: typeof ChangeInvoiceStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add limited users
*/
readonly "addLimitedUsers": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddLimitedUsersPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof AddLimitedUsersRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddLimitedUsersPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof AddLimitedUsersRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a member's profile
*/
readonly "getMemberProfile": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetMemberProfilePathParams.Encoded)["workspaceId"], userId: (typeof GetMemberProfilePathParams.Encoded)["userId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetMemberProfile200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetMemberProfilePathParams.Encoded)["workspaceId"], userId: (typeof GetMemberProfilePathParams.Encoded)["userId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetMemberProfile200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a member's profile
*/
readonly "updateMemberProfileWithAdditionalData": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateMemberProfileWithAdditionalDataPathParams.Encoded)["workspaceId"], userId: (typeof UpdateMemberProfileWithAdditionalDataPathParams.Encoded)["userId"], options: { readonly payload: typeof UpdateMemberProfileWithAdditionalDataRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateMemberProfileWithAdditionalData200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateMemberProfileWithAdditionalDataPathParams.Encoded)["workspaceId"], userId: (typeof UpdateMemberProfileWithAdditionalDataPathParams.Encoded)["userId"], options: { readonly payload: typeof UpdateMemberProfileWithAdditionalDataRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateMemberProfileWithAdditionalData200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all projects on a workspace
*/
readonly "getProjects": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetProjectsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetProjects200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetProjectsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetProjects200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new project
*/
readonly "createNewProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateNewProjectPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateNewProjectRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateNewProject201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateNewProjectPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateNewProjectRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateNewProject201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create project from a template
*/
readonly "createProjectFromTemplate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateProjectFromTemplatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateProjectFromTemplateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateProjectFromTemplate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateProjectFromTemplatePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateProjectFromTemplateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateProjectFromTemplate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find a project by ID
*/
readonly "getProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetProjectPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetProjectParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetProjectPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetProjectParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a project on a workspace
*/
readonly "updateProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateProjectPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateProjectPathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateProjectRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateProjectPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateProjectPathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateProjectRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a project from a workspace
*/
readonly "deleteProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteProjectPathParams.Encoded)["workspaceId"], projectId: (typeof DeleteProjectPathParams.Encoded)["projectId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteProjectPathParams.Encoded)["workspaceId"], projectId: (typeof DeleteProjectPathParams.Encoded)["projectId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get custom fields on a project
*/
readonly "getCustomFieldsOfProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCustomFieldsOfProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetCustomFieldsOfProjectPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetCustomFieldsOfProjectParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetCustomFieldsOfProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetCustomFieldsOfProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetCustomFieldsOfProjectPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetCustomFieldsOfProjectParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetCustomFieldsOfProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Remove custom field from a project
*/
readonly "removeDefaultValueOfProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["workspaceId"], projectId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["projectId"], customFieldId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["customFieldId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<RemoveDefaultValueOfProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["workspaceId"], projectId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["projectId"], customFieldId: (typeof RemoveDefaultValueOfProjectPathParams.Encoded)["customFieldId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<RemoveDefaultValueOfProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update custom field on a project
*/
readonly "editProjectCustomFieldDefaultValue": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["workspaceId"], projectId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["projectId"], customFieldId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["customFieldId"], options: { readonly payload: typeof EditProjectCustomFieldDefaultValueRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<EditProjectCustomFieldDefaultValue200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["workspaceId"], projectId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["projectId"], customFieldId: (typeof EditProjectCustomFieldDefaultValuePathParams.Encoded)["customFieldId"], options: { readonly payload: typeof EditProjectCustomFieldDefaultValueRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<EditProjectCustomFieldDefaultValue200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update project estimate
*/
readonly "updateEstimate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateEstimatePathParams.Encoded)["workspaceId"], projectId: (typeof UpdateEstimatePathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateEstimateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateEstimate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateEstimatePathParams.Encoded)["workspaceId"], projectId: (typeof UpdateEstimatePathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateEstimateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateEstimate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Assign/remove users to/from the project
*/
readonly "addUsersToProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersToProjectPathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersToProjectPathParams.Encoded)["projectId"], options: { readonly payload: typeof AddUsersToProjectRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersToProjectPathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersToProjectPathParams.Encoded)["projectId"], options: { readonly payload: typeof AddUsersToProjectRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update project memberships
*/
readonly "updateMemberships": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateMembershipsPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateMembershipsPathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateMembershipsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateMemberships200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateMembershipsPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateMembershipsPathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateMembershipsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateMemberships200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find tasks on a project
*/
readonly "getTasks": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTasksPathParams.Encoded)["workspaceId"], projectId: (typeof GetTasksPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetTasksParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTasks200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTasksPathParams.Encoded)["workspaceId"], projectId: (typeof GetTasksPathParams.Encoded)["projectId"], options: { readonly params?: typeof GetTasksParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTasks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new task on a project
*/
readonly "createTask": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTaskPathParams.Encoded)["workspaceId"], projectId: (typeof CreateTaskPathParams.Encoded)["projectId"], options: { readonly params?: typeof CreateTaskParams.Encoded | undefined; readonly payload: typeof CreateTaskRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateTask201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTaskPathParams.Encoded)["workspaceId"], projectId: (typeof CreateTaskPathParams.Encoded)["projectId"], options: { readonly params?: typeof CreateTaskParams.Encoded | undefined; readonly payload: typeof CreateTaskRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateTask201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a task's cost rate
*/
readonly "setTaskCostRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetTaskCostRatePathParams.Encoded)["workspaceId"], projectId: (typeof SetTaskCostRatePathParams.Encoded)["projectId"], id: (typeof SetTaskCostRatePathParams.Encoded)["id"], options: { readonly payload: typeof SetTaskCostRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetTaskCostRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetTaskCostRatePathParams.Encoded)["workspaceId"], projectId: (typeof SetTaskCostRatePathParams.Encoded)["projectId"], id: (typeof SetTaskCostRatePathParams.Encoded)["id"], options: { readonly payload: typeof SetTaskCostRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetTaskCostRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a task's billable rate
*/
readonly "setTaskHourlyRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetTaskHourlyRatePathParams.Encoded)["workspaceId"], projectId: (typeof SetTaskHourlyRatePathParams.Encoded)["projectId"], id: (typeof SetTaskHourlyRatePathParams.Encoded)["id"], options: { readonly payload: typeof SetTaskHourlyRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetTaskHourlyRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetTaskHourlyRatePathParams.Encoded)["workspaceId"], projectId: (typeof SetTaskHourlyRatePathParams.Encoded)["projectId"], id: (typeof SetTaskHourlyRatePathParams.Encoded)["id"], options: { readonly payload: typeof SetTaskHourlyRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetTaskHourlyRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a task by id
*/
readonly "getTask": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTaskPathParams.Encoded)["workspaceId"], projectId: (typeof GetTaskPathParams.Encoded)["projectId"], taskId: (typeof GetTaskPathParams.Encoded)["taskId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTask200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTaskPathParams.Encoded)["workspaceId"], projectId: (typeof GetTaskPathParams.Encoded)["projectId"], taskId: (typeof GetTaskPathParams.Encoded)["taskId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTask200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a task on a project
*/
readonly "updateTask": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTaskPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateTaskPathParams.Encoded)["projectId"], taskId: (typeof UpdateTaskPathParams.Encoded)["taskId"], options: { readonly params?: typeof UpdateTaskParams.Encoded | undefined; readonly payload: typeof UpdateTaskRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateTask200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTaskPathParams.Encoded)["workspaceId"], projectId: (typeof UpdateTaskPathParams.Encoded)["projectId"], taskId: (typeof UpdateTaskPathParams.Encoded)["taskId"], options: { readonly params?: typeof UpdateTaskParams.Encoded | undefined; readonly payload: typeof UpdateTaskRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateTask200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a task from a project
*/
readonly "deleteTask": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTaskPathParams.Encoded)["workspaceId"], projectId: (typeof DeleteTaskPathParams.Encoded)["projectId"], taskId: (typeof DeleteTaskPathParams.Encoded)["taskId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteTask200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTaskPathParams.Encoded)["workspaceId"], projectId: (typeof DeleteTaskPathParams.Encoded)["projectId"], taskId: (typeof DeleteTaskPathParams.Encoded)["taskId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteTask200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a project template
*/
readonly "updateIsProjectTemplate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateIsProjectTemplatePathParams.Encoded)["workspaceId"], projectId: (typeof UpdateIsProjectTemplatePathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateIsProjectTemplateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateIsProjectTemplate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateIsProjectTemplatePathParams.Encoded)["workspaceId"], projectId: (typeof UpdateIsProjectTemplatePathParams.Encoded)["projectId"], options: { readonly payload: typeof UpdateIsProjectTemplateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateIsProjectTemplate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update project user's cost rate
*/
readonly "addUsersCostRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersCostRatePathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersCostRatePathParams.Encoded)["projectId"], userId: (typeof AddUsersCostRatePathParams.Encoded)["userId"], options: { readonly payload: typeof AddUsersCostRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<AddUsersCostRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersCostRatePathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersCostRatePathParams.Encoded)["projectId"], userId: (typeof AddUsersCostRatePathParams.Encoded)["userId"], options: { readonly payload: typeof AddUsersCostRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<AddUsersCostRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a project user's billable rate
*/
readonly "addUsersHourlyRate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersHourlyRatePathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersHourlyRatePathParams.Encoded)["projectId"], userId: (typeof AddUsersHourlyRatePathParams.Encoded)["userId"], options: { readonly payload: typeof AddUsersHourlyRateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<AddUsersHourlyRate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersHourlyRatePathParams.Encoded)["workspaceId"], projectId: (typeof AddUsersHourlyRatePathParams.Encoded)["projectId"], userId: (typeof AddUsersHourlyRatePathParams.Encoded)["userId"], options: { readonly payload: typeof AddUsersHourlyRateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<AddUsersHourlyRate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all assignments
*/
readonly "getAllAssignments": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAllAssignmentsPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetAllAssignmentsParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAllAssignments200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAllAssignmentsPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetAllAssignmentsParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAllAssignments200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all scheduled assignments per project
*/
readonly "getProjectTotals": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectTotalsPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetProjectTotalsParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetProjectTotals200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectTotalsPathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetProjectTotalsParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetProjectTotals200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all scheduled assignments per project
*/
readonly "getFilteredProjectTotals": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetFilteredProjectTotalsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetFilteredProjectTotalsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetFilteredProjectTotals200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetFilteredProjectTotalsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetFilteredProjectTotalsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetFilteredProjectTotals200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all scheduled assignments on project
*/
readonly "getProjectTotalsForSingleProject": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectTotalsForSingleProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetProjectTotalsForSingleProjectPathParams.Encoded)["projectId"], options: { readonly params: typeof GetProjectTotalsForSingleProjectParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetProjectTotalsForSingleProject200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetProjectTotalsForSingleProjectPathParams.Encoded)["workspaceId"], projectId: (typeof GetProjectTotalsForSingleProjectPathParams.Encoded)["projectId"], options: { readonly params: typeof GetProjectTotalsForSingleProjectParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetProjectTotalsForSingleProject200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Publish assignments
*/
readonly "publishAssignments": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof PublishAssignmentsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof PublishAssignmentsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof PublishAssignmentsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof PublishAssignmentsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create assignment
*
* Team managers (custom roles included) with assignment creation enabled can create assignments for users they manage.
*/
readonly "createRecurring": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateRecurringPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateRecurringRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateRecurring201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateRecurringPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateRecurringRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateRecurring201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete assignment
*
* Team managers (custom roles included) with assignment creation enabled can delete assignments of users they manage.
*/
readonly "deleteRRecurringAssignment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteRRecurringAssignmentPathParams.Encoded)["workspaceId"], assignmentId: (typeof DeleteRRecurringAssignmentPathParams.Encoded)["assignmentId"], options: { readonly params?: typeof DeleteRRecurringAssignmentParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteRRecurringAssignment200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteRRecurringAssignmentPathParams.Encoded)["workspaceId"], assignmentId: (typeof DeleteRRecurringAssignmentPathParams.Encoded)["assignmentId"], options: { readonly params?: typeof DeleteRRecurringAssignmentParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteRRecurringAssignment200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update assignment
*
* Team managers (custom roles included) with assignment creation enabled can update assignments of users they manage.
*/
readonly "editRecurring": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditRecurringPathParams.Encoded)["workspaceId"], assignmentId: (typeof EditRecurringPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof EditRecurringRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<EditRecurring200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditRecurringPathParams.Encoded)["workspaceId"], assignmentId: (typeof EditRecurringPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof EditRecurringRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<EditRecurring200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Change the recurring period
*
* Team managers (custom roles included) with assignment creation enabled can change the recurring period of assignments of users they manage.
*/
readonly "editRecurringPeriod": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditRecurringPeriodPathParams.Encoded)["workspaceId"], assignmentId: (typeof EditRecurringPeriodPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof EditRecurringPeriodRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<EditRecurringPeriod200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof EditRecurringPeriodPathParams.Encoded)["workspaceId"], assignmentId: (typeof EditRecurringPeriodPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof EditRecurringPeriodRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<EditRecurringPeriod200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get total of users' capacity on workspace
*/
readonly "getUserTotals": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserTotalsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetUserTotalsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUserTotals200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserTotalsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetUserTotalsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetUserTotals200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get total capacity of a user
*
* Team managers (custom roles included) can get totals of users they manage.
*/
readonly "getUserTotalsForSingleUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserTotalsForSingleUserPathParams.Encoded)["workspaceId"], userId: (typeof GetUserTotalsForSingleUserPathParams.Encoded)["userId"], options: { readonly params: typeof GetUserTotalsForSingleUserParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUserTotalsForSingleUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserTotalsForSingleUserPathParams.Encoded)["workspaceId"], userId: (typeof GetUserTotalsForSingleUserPathParams.Encoded)["userId"], options: { readonly params: typeof GetUserTotalsForSingleUserParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetUserTotalsForSingleUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Copy a scheduled assignment
*
* Team managers (custom roles included) with assignment creation enabled can copy assignments of users they manage to users they manage.
*/
readonly "copyAssignment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CopyAssignmentPathParams.Encoded)["workspaceId"], assignmentId: (typeof CopyAssignmentPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof CopyAssignmentRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CopyAssignment200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CopyAssignmentPathParams.Encoded)["workspaceId"], assignmentId: (typeof CopyAssignmentPathParams.Encoded)["assignmentId"], options: { readonly payload: typeof CopyAssignmentRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CopyAssignment200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find tags on a workspace
*/
readonly "getTags": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTagsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetTagsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTags200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTagsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetTagsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTags200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new tag
*/
readonly "createNewTag": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateNewTagPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateNewTagRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateNewTag201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateNewTagPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateNewTagRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateNewTag201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a tag by ID
*/
readonly "getTag": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTagPathParams.Encoded)["workspaceId"], id: (typeof GetTagPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTag200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTagPathParams.Encoded)["workspaceId"], id: (typeof GetTagPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTag200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a tag
*/
readonly "updateTag": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTagPathParams.Encoded)["workspaceId"], id: (typeof UpdateTagPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateTagRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateTag200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTagPathParams.Encoded)["workspaceId"], id: (typeof UpdateTagPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateTagRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateTag200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a tag
*/
readonly "deleteTag": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTagPathParams.Encoded)["workspaceId"], id: (typeof DeleteTagPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteTag200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTagPathParams.Encoded)["workspaceId"], id: (typeof DeleteTagPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteTag200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all templates on a workspace
*/
readonly "getTemplates": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTemplatesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetTemplatesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTemplates200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTemplatesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetTemplatesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTemplates200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create templates on a workspace
*/
readonly "createMany": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateManyPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateManyRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateMany200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateManyPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateManyRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateMany200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get template by ID on a workspace
*/
readonly "getTemplate": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTemplatePathParams.Encoded)["workspaceId"], templateId: (typeof GetTemplatePathParams.Encoded)["templateId"], options: { readonly params?: typeof GetTemplateParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTemplate200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTemplatePathParams.Encoded)["workspaceId"], templateId: (typeof GetTemplatePathParams.Encoded)["templateId"], options: { readonly params?: typeof GetTemplateParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTemplate200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a template
*/
readonly "delete1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof Delete1PathParams.Encoded)["workspaceId"], templateId: (typeof Delete1PathParams.Encoded)["templateId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<Delete1200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof Delete1PathParams.Encoded)["workspaceId"], templateId: (typeof Delete1PathParams.Encoded)["templateId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<Delete1200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a template
*/
readonly "update": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePathParams.Encoded)["workspaceId"], templateId: (typeof UpdatePathParams.Encoded)["templateId"], options: { readonly payload: typeof UpdateRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<Update200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePathParams.Encoded)["workspaceId"], templateId: (typeof UpdatePathParams.Encoded)["templateId"], options: { readonly payload: typeof UpdateRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<Update200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new time entry
*
* Important: if workspace has time entry custom fields configured that are marked as required you must provide them in the `customFields` array.
*/
readonly "createTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeEntryPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateTimeEntryRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateTimeEntry201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeEntryPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateTimeEntryRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateTimeEntry201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get multiple time entries on a workspace
*/
readonly "getMultipleTimeEntries": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetMultipleTimeEntriesPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetMultipleTimeEntriesRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetMultipleTimeEntries200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetMultipleTimeEntriesPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetMultipleTimeEntriesRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetMultipleTimeEntries200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Mark time entries as invoiced
*/
readonly "updateInvoicedStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoicedStatusPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof UpdateInvoicedStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateInvoicedStatusPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof UpdateInvoicedStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all in progress time entries on a workspace
*/
readonly "getInProgressTimeEntries": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInProgressTimeEntriesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetInProgressTimeEntriesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetInProgressTimeEntriesPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetInProgressTimeEntriesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a specific time entry on a workspace
*/
readonly "getTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof GetTimeEntryPathParams.Encoded)["id"], options: { readonly params?: typeof GetTimeEntryParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTimeEntry200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof GetTimeEntryPathParams.Encoded)["id"], options: { readonly params?: typeof GetTimeEntryParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTimeEntry200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update time entry on a workspace
*/
readonly "updateTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof UpdateTimeEntryPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateTimeEntryRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateTimeEntry200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof UpdateTimeEntryPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateTimeEntryRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateTimeEntry200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a time entry from a workspace
*/
readonly "deleteTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof DeleteTimeEntryPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTimeEntryPathParams.Encoded)["workspaceId"], id: (typeof DeleteTimeEntryPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Creates a new balance assignment for a user in policy
*/
readonly "createBalanceAssignment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateBalanceAssignmentPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateBalanceAssignmentRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateBalanceAssignmentPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateBalanceAssignmentRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all balance assignments of a user in policy
*/
readonly "getBalanceAssignmentsForUserAndPolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["workspaceId"], userId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["userId"], policyId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["policyId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["workspaceId"], userId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["userId"], policyId: (typeof GetBalanceAssignmentsForUserAndPolicyPathParams.Encoded)["policyId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Updates a specific balance assignment
*/
readonly "updateBalanceAssignment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["workspaceId"], balanceAssignmentId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["balanceAssignmentId"], userId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["userId"], policyId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["policyId"], options: { readonly payload: typeof UpdateBalanceAssignmentRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["workspaceId"], balanceAssignmentId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["balanceAssignmentId"], userId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["userId"], policyId: (typeof UpdateBalanceAssignmentPathParams.Encoded)["policyId"], options: { readonly payload: typeof UpdateBalanceAssignmentRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Deletes a specific balance assignment
*/
readonly "deleteBalanceAssignment": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["workspaceId"], balanceAssignmentId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["balanceAssignmentId"], userId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["userId"], policyId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["policyId"], options: { readonly payload: typeof DeleteBalanceAssignmentRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["workspaceId"], balanceAssignmentId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["balanceAssignmentId"], userId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["userId"], policyId: (typeof DeleteBalanceAssignmentPathParams.Encoded)["policyId"], options: { readonly payload: typeof DeleteBalanceAssignmentRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get balances for a policy
*/
readonly "getBalancesForPolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalancesForPolicyPathParams.Encoded)["workspaceId"], policyId: (typeof GetBalancesForPolicyPathParams.Encoded)["policyId"], options: { readonly params?: typeof GetBalancesForPolicyParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalancesForPolicyPathParams.Encoded)["workspaceId"], policyId: (typeof GetBalancesForPolicyPathParams.Encoded)["policyId"], options: { readonly params?: typeof GetBalancesForPolicyParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a balance
*/
readonly "updateBalance": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateBalancePathParams.Encoded)["workspaceId"], policyId: (typeof UpdateBalancePathParams.Encoded)["policyId"], options: { readonly payload: typeof UpdateBalanceRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateBalancePathParams.Encoded)["workspaceId"], policyId: (typeof UpdateBalancePathParams.Encoded)["policyId"], options: { readonly payload: typeof UpdateBalanceRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get balance for a user
*/
readonly "getBalancesForUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalancesForUserPathParams.Encoded)["workspaceId"], userId: (typeof GetBalancesForUserPathParams.Encoded)["userId"], options: { readonly params?: typeof GetBalancesForUserParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetBalancesForUserPathParams.Encoded)["workspaceId"], userId: (typeof GetBalancesForUserPathParams.Encoded)["userId"], options: { readonly params?: typeof GetBalancesForUserParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get policies on a workspace
*/
readonly "findPoliciesForWorkspace": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof FindPoliciesForWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params?: typeof FindPoliciesForWorkspaceParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<FindPoliciesForWorkspace200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof FindPoliciesForWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params?: typeof FindPoliciesForWorkspaceParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<FindPoliciesForWorkspace200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a time off policy
*/
readonly "createPolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreatePolicyPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreatePolicyRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreatePolicy201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreatePolicyPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreatePolicyRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreatePolicy201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a time off policy
*/
readonly "getPolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetPolicyPathParams.Encoded)["workspaceId"], id: (typeof GetPolicyPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetPolicy200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetPolicyPathParams.Encoded)["workspaceId"], id: (typeof GetPolicyPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetPolicy200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a policy
*/
readonly "updatePolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePolicyPathParams.Encoded)["workspaceId"], id: (typeof UpdatePolicyPathParams.Encoded)["id"], options: { readonly payload: typeof UpdatePolicyRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdatePolicy200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePolicyPathParams.Encoded)["workspaceId"], id: (typeof UpdatePolicyPathParams.Encoded)["id"], options: { readonly payload: typeof UpdatePolicyRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdatePolicy200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a policy
*/
readonly "deletePolicy": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePolicyPathParams.Encoded)["workspaceId"], id: (typeof DeletePolicyPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeletePolicyPathParams.Encoded)["workspaceId"], id: (typeof DeletePolicyPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Change a policy status
*/
readonly "updatePolicyStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePolicyStatusPathParams.Encoded)["workspaceId"], id: (typeof UpdatePolicyStatusPathParams.Encoded)["id"], options: { readonly payload: typeof UpdatePolicyStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdatePolicyStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdatePolicyStatusPathParams.Encoded)["workspaceId"], id: (typeof UpdatePolicyStatusPathParams.Encoded)["id"], options: { readonly payload: typeof UpdatePolicyStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdatePolicyStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a time off request
*/
readonly "createTimeOffRequest": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeOffRequestPathParams.Encoded)["workspaceId"], policyId: (typeof CreateTimeOffRequestPathParams.Encoded)["policyId"], options: { readonly params?: typeof CreateTimeOffRequestParams.Encoded | undefined; readonly payload: typeof CreateTimeOffRequestRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateTimeOffRequest200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeOffRequestPathParams.Encoded)["workspaceId"], policyId: (typeof CreateTimeOffRequestPathParams.Encoded)["policyId"], options: { readonly params?: typeof CreateTimeOffRequestParams.Encoded | undefined; readonly payload: typeof CreateTimeOffRequestRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateTimeOffRequest200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a time off request
*/
readonly "deleteTimeOffRequest": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTimeOffRequestPathParams.Encoded)["workspaceId"], policyId: (typeof DeleteTimeOffRequestPathParams.Encoded)["policyId"], requestId: (typeof DeleteTimeOffRequestPathParams.Encoded)["requestId"], options: { readonly params?: typeof DeleteTimeOffRequestParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteTimeOffRequest200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteTimeOffRequestPathParams.Encoded)["workspaceId"], policyId: (typeof DeleteTimeOffRequestPathParams.Encoded)["policyId"], requestId: (typeof DeleteTimeOffRequestPathParams.Encoded)["requestId"], options: { readonly params?: typeof DeleteTimeOffRequestParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteTimeOffRequest200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Change a time off request status
*/
readonly "changeTimeOffRequestStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["workspaceId"], policyId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["policyId"], requestId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["requestId"], options: { readonly params?: typeof ChangeTimeOffRequestStatusParams.Encoded | undefined; readonly payload: typeof ChangeTimeOffRequestStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<ChangeTimeOffRequestStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["workspaceId"], policyId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["policyId"], requestId: (typeof ChangeTimeOffRequestStatusPathParams.Encoded)["requestId"], options: { readonly params?: typeof ChangeTimeOffRequestStatusParams.Encoded | undefined; readonly payload: typeof ChangeTimeOffRequestStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<ChangeTimeOffRequestStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a time off request for a user
*/
readonly "createTimeOffRequestForOther": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["workspaceId"], policyId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["policyId"], userId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateTimeOffRequestForOtherParams.Encoded | undefined; readonly payload: typeof CreateTimeOffRequestForOtherRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateTimeOffRequestForOther200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["workspaceId"], policyId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["policyId"], userId: (typeof CreateTimeOffRequestForOtherPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateTimeOffRequestForOtherParams.Encoded | undefined; readonly payload: typeof CreateTimeOffRequestForOtherRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateTimeOffRequestForOther200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all time off requests on a workspace
*/
readonly "getTimeOffRequest": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeOffRequestPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetTimeOffRequestRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTimeOffRequest200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeOffRequestPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetTimeOffRequestRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetTimeOffRequest200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find all groups on a workspace
*/
readonly "getUserGroups": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserGroupsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetUserGroupsParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUserGroups200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUserGroupsPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetUserGroupsParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetUserGroups200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new group
*/
readonly "createUserGroup": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateUserGroupPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateUserGroupRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateUserGroup201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateUserGroupPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateUserGroupRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateUserGroup201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a group
*/
readonly "updateUserGroup": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateUserGroupPathParams.Encoded)["workspaceId"], id: (typeof UpdateUserGroupPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateUserGroupRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateUserGroup200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateUserGroupPathParams.Encoded)["workspaceId"], id: (typeof UpdateUserGroupPathParams.Encoded)["id"], options: { readonly payload: typeof UpdateUserGroupRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateUserGroup200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a group
*/
readonly "deleteUserGroup": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserGroupPathParams.Encoded)["workspaceId"], id: (typeof DeleteUserGroupPathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteUserGroup200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserGroupPathParams.Encoded)["workspaceId"], id: (typeof DeleteUserGroupPathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteUserGroup200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add users to a group
*/
readonly "addUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUserPathParams.Encoded)["workspaceId"], userGroupId: (typeof AddUserPathParams.Encoded)["userGroupId"], options: { readonly payload: typeof AddUserRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<AddUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUserPathParams.Encoded)["workspaceId"], userGroupId: (typeof AddUserPathParams.Encoded)["userGroupId"], options: { readonly payload: typeof AddUserRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<AddUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Remove a user from a group
*/
readonly "deleteUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserPathParams.Encoded)["workspaceId"], userGroupId: (typeof DeleteUserPathParams.Encoded)["userGroupId"], userId: (typeof DeleteUserPathParams.Encoded)["userId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserPathParams.Encoded)["workspaceId"], userGroupId: (typeof DeleteUserPathParams.Encoded)["userGroupId"], userId: (typeof DeleteUserPathParams.Encoded)["userId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DeleteUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get time entries for a user on a workspace
*/
readonly "getTimeEntries": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeEntriesPathParams.Encoded)["workspaceId"], userId: (typeof GetTimeEntriesPathParams.Encoded)["userId"], options: { readonly params?: typeof GetTimeEntriesParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetTimeEntries200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetTimeEntriesPathParams.Encoded)["workspaceId"], userId: (typeof GetTimeEntriesPathParams.Encoded)["userId"], options: { readonly params?: typeof GetTimeEntriesParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetTimeEntries200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Bulk edit time entries
*/
readonly "replaceMany": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ReplaceManyPathParams.Encoded)["workspaceId"], userId: (typeof ReplaceManyPathParams.Encoded)["userId"], options: { readonly params?: typeof ReplaceManyParams.Encoded | undefined; readonly payload: typeof ReplaceManyRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<ReplaceMany200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof ReplaceManyPathParams.Encoded)["workspaceId"], userId: (typeof ReplaceManyPathParams.Encoded)["userId"], options: { readonly params?: typeof ReplaceManyParams.Encoded | undefined; readonly payload: typeof ReplaceManyRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<ReplaceMany200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add a new time entry for another user on workspace
*/
readonly "createForOthers": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateForOthersPathParams.Encoded)["workspaceId"], userId: (typeof CreateForOthersPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateForOthersParams.Encoded | undefined; readonly payload: typeof CreateForOthersRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateForOthers201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateForOthersPathParams.Encoded)["workspaceId"], userId: (typeof CreateForOthersPathParams.Encoded)["userId"], options: { readonly params?: typeof CreateForOthersParams.Encoded | undefined; readonly payload: typeof CreateForOthersRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateForOthers201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete all time entries for a user on a workspace
*/
readonly "deleteMany": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteManyPathParams.Encoded)["workspaceId"], userId: (typeof DeleteManyPathParams.Encoded)["userId"], options: { readonly params: typeof DeleteManyParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<DeleteMany200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteManyPathParams.Encoded)["workspaceId"], userId: (typeof DeleteManyPathParams.Encoded)["userId"], options: { readonly params: typeof DeleteManyParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<DeleteMany200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Stop a currently running timer on a workspace for a user
*/
readonly "stopRunningTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof StopRunningTimeEntryPathParams.Encoded)["workspaceId"], userId: (typeof StopRunningTimeEntryPathParams.Encoded)["userId"], options: { readonly payload: typeof StopRunningTimeEntryRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<StopRunningTimeEntry200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof StopRunningTimeEntryPathParams.Encoded)["workspaceId"], userId: (typeof StopRunningTimeEntryPathParams.Encoded)["userId"], options: { readonly payload: typeof StopRunningTimeEntryRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<StopRunningTimeEntry200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Duplicate a time entry
*/
readonly "duplicateTimeEntry": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DuplicateTimeEntryPathParams.Encoded)["workspaceId"], userId: (typeof DuplicateTimeEntryPathParams.Encoded)["userId"], id: (typeof DuplicateTimeEntryPathParams.Encoded)["id"], options: { readonly params?: typeof DuplicateTimeEntryParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<DuplicateTimeEntry201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DuplicateTimeEntryPathParams.Encoded)["workspaceId"], userId: (typeof DuplicateTimeEntryPathParams.Encoded)["userId"], id: (typeof DuplicateTimeEntryPathParams.Encoded)["id"], options: { readonly params?: typeof DuplicateTimeEntryParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<DuplicateTimeEntry201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find all users on a workspace
*/
readonly "getUsersOfWorkspace": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUsersOfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetUsersOfWorkspaceParams.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetUsersOfWorkspace200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetUsersOfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly params: typeof GetUsersOfWorkspaceParams.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetUsersOfWorkspace200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Add user to a workspace
*
* You can add users to a workspace via API only if that workspace has a paid subscription. If the workspace has a paid subscription, you can add as many users as you want but you are limited by the number of paid user seats on that workspace.
*/
readonly "addUsers": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersPathParams.Encoded)["workspaceId"], options: { readonly params: typeof AddUsersParams.Encoded; readonly payload: typeof AddUsersRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<AddUsers200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof AddUsersPathParams.Encoded)["workspaceId"], options: { readonly params: typeof AddUsersParams.Encoded; readonly payload: typeof AddUsersRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<AddUsers200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Filter workspace users
*/
readonly "filterUsersOfWorkspace": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof FilterUsersOfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof FilterUsersOfWorkspaceRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<FilterUsersOfWorkspace200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof FilterUsersOfWorkspacePathParams.Encoded)["workspaceId"], options: { readonly payload: typeof FilterUsersOfWorkspaceRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<FilterUsersOfWorkspace200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a user's status
*/
readonly "updateUserStatus": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateUserStatusPathParams.Encoded)["workspaceId"], userId: (typeof UpdateUserStatusPathParams.Encoded)["userId"], options: { readonly payload: typeof UpdateUserStatusRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateUserStatus200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateUserStatusPathParams.Encoded)["workspaceId"], userId: (typeof UpdateUserStatusPathParams.Encoded)["userId"], options: { readonly payload: typeof UpdateUserStatusRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateUserStatus200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Remove user from a workspace
*
* This endpoint is not functional and has been deprecated. A user can be removed/deleted on the CAKE.com Account Members page after deactivating all their existing memberships on all workspaces within an organization.
*/
readonly "removeMember": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveMemberPathParams.Encoded)["workspaceId"], userId: (typeof RemoveMemberPathParams.Encoded)["userId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<RemoveMember200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof RemoveMemberPathParams.Encoded)["workspaceId"], userId: (typeof RemoveMemberPathParams.Encoded)["userId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<RemoveMember200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a user's cost rate
*/
readonly "setCostRateForUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetCostRateForUserPathParams.Encoded)["workspaceId"], userId: (typeof SetCostRateForUserPathParams.Encoded)["userId"], options: { readonly payload: typeof SetCostRateForUserRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetCostRateForUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetCostRateForUserPathParams.Encoded)["workspaceId"], userId: (typeof SetCostRateForUserPathParams.Encoded)["userId"], options: { readonly payload: typeof SetCostRateForUserRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetCostRateForUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a user's custom field
*/
readonly "upsertUserCustomFieldValue": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["workspaceId"], userId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["userId"], customFieldId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["customFieldId"], options: { readonly payload: typeof UpsertUserCustomFieldValueRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpsertUserCustomFieldValue201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["workspaceId"], userId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["userId"], customFieldId: (typeof UpsertUserCustomFieldValuePathParams.Encoded)["customFieldId"], options: { readonly payload: typeof UpsertUserCustomFieldValueRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpsertUserCustomFieldValue201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a user's hourly rate
*/
readonly "setHourlyRateForUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetHourlyRateForUserPathParams.Encoded)["workspaceId"], userId: (typeof SetHourlyRateForUserPathParams.Encoded)["userId"], options: { readonly payload: typeof SetHourlyRateForUserRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<SetHourlyRateForUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SetHourlyRateForUserPathParams.Encoded)["workspaceId"], userId: (typeof SetHourlyRateForUserPathParams.Encoded)["userId"], options: { readonly payload: typeof SetHourlyRateForUserRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<SetHourlyRateForUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Find user's team manager
*/
readonly "getManagersOfUser": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetManagersOfUserPathParams.Encoded)["workspaceId"], userId: (typeof GetManagersOfUserPathParams.Encoded)["userId"], options: { readonly params?: typeof GetManagersOfUserParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetManagersOfUser200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetManagersOfUserPathParams.Encoded)["workspaceId"], userId: (typeof GetManagersOfUserPathParams.Encoded)["userId"], options: { readonly params?: typeof GetManagersOfUserParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetManagersOfUser200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Give manager role to a user
*/
readonly "createUserRole": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateUserRolePathParams.Encoded)["workspaceId"], userId: (typeof CreateUserRolePathParams.Encoded)["userId"], options: { readonly payload: typeof CreateUserRoleRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateUserRole201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateUserRolePathParams.Encoded)["workspaceId"], userId: (typeof CreateUserRolePathParams.Encoded)["userId"], options: { readonly payload: typeof CreateUserRoleRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateUserRole201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Remove user's manager role
*/
readonly "deleteUserRole": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserRolePathParams.Encoded)["workspaceId"], userId: (typeof DeleteUserRolePathParams.Encoded)["userId"], options: { readonly payload: typeof DeleteUserRoleRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteUserRolePathParams.Encoded)["workspaceId"], userId: (typeof DeleteUserRolePathParams.Encoded)["userId"], options: { readonly payload: typeof DeleteUserRoleRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all webhooks on a workspace
*/
readonly "getWebhooks": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhooksPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetWebhooksParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetWebhooks200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhooksPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetWebhooksParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetWebhooks200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a webhook
*
* Creating a webhook generates a new token which can be used to verify that the webhook being sent was sent by Clockify, as it will always be present in the header.
*/
readonly "createWebhook": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateWebhookPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateWebhookRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<CreateWebhook201, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof CreateWebhookPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof CreateWebhookRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<CreateWebhook201, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get a specific webhook by id
*/
readonly "getWebhook": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof GetWebhookPathParams.Encoded)["webhookId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GetWebhook200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof GetWebhookPathParams.Encoded)["webhookId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetWebhook200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a webhook
*/
readonly "updateWebhook": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof UpdateWebhookPathParams.Encoded)["webhookId"], options: { readonly payload: typeof UpdateWebhookRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<UpdateWebhook200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof UpdateWebhookPathParams.Encoded)["webhookId"], options: { readonly payload: typeof UpdateWebhookRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<UpdateWebhook200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a webhook
*/
readonly "deleteWebhook": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof DeleteWebhookPathParams.Encoded)["webhookId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof DeleteWebhookPathParams.Encoded)["webhookId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get logs for a webhook
*/
readonly "getLogsForWebhook": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetLogsForWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof GetLogsForWebhookPathParams.Encoded)["webhookId"], options: { readonly params?: typeof GetLogsForWebhookParams.Encoded | undefined; readonly payload: typeof GetLogsForWebhookRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetLogsForWebhook200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetLogsForWebhookPathParams.Encoded)["workspaceId"], webhookId: (typeof GetLogsForWebhookPathParams.Encoded)["webhookId"], options: { readonly params?: typeof GetLogsForWebhookParams.Encoded | undefined; readonly payload: typeof GetLogsForWebhookRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetLogsForWebhook200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get webhook event statuses for a webhook
*/
readonly "getWebhookEventStatusesWithLatestLog": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhookEventStatusesWithLatestLogPathParams.Encoded)["workspaceId"], webhookId: (typeof GetWebhookEventStatusesWithLatestLogPathParams.Encoded)["webhookId"], options: { readonly params?: typeof GetWebhookEventStatusesWithLatestLogParams.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetWebhookEventStatusesWithLatestLog200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetWebhookEventStatusesWithLatestLogPathParams.Encoded)["workspaceId"], webhookId: (typeof GetWebhookEventStatusesWithLatestLogPathParams.Encoded)["webhookId"], options: { readonly params?: typeof GetWebhookEventStatusesWithLatestLogParams.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GetWebhookEventStatusesWithLatestLog200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate a new token
*
* Generates a new webhook token and invalidates previous one
*/
readonly "generateNewToken": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateNewTokenPathParams.Encoded)["workspaceId"], webhookId: (typeof GenerateNewTokenPathParams.Encoded)["webhookId"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<GenerateNewToken200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateNewTokenPathParams.Encoded)["workspaceId"], webhookId: (typeof GenerateNewTokenPathParams.Encoded)["webhookId"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<GenerateNewToken200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate shared report by ID
*
* Response depends on report type and export type. Given example is for SUMMARY report and JSON exportType.
*
* Shared report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "generateSharedReportV1": {
    <Config extends OperationConfig | undefined = undefined>(id: (typeof GenerateSharedReportV1PathParams.Encoded)["id"], options: { readonly params?: typeof GenerateSharedReportV1Params.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(id: (typeof GenerateSharedReportV1PathParams.Encoded)["id"], options: { readonly params?: typeof GenerateSharedReportV1Params.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate an attendance report
*/
readonly "generateAttendanceReport": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateAttendanceReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateAttendanceReportParams.Encoded | undefined; readonly payload: typeof GenerateAttendanceReportRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateAttendanceReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateAttendanceReportParams.Encoded | undefined; readonly payload: typeof GenerateAttendanceReportRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate a detailed report
*
* Detailed report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "generateDetailedReport": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateDetailedReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateDetailedReportParams.Encoded | undefined; readonly payload: typeof GenerateDetailedReportRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateDetailedReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateDetailedReportParams.Encoded | undefined; readonly payload: typeof GenerateDetailedReportRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate an expense report
*
* Expense report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "generateDetailedReportV1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateDetailedReportV1PathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GenerateDetailedReportV1RequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GenerateDetailedReportV1200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateDetailedReportV1PathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GenerateDetailedReportV1RequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GenerateDetailedReportV1200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate a summary report
*
* Summary report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "generateSummaryReport": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateSummaryReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateSummaryReportParams.Encoded | undefined; readonly payload: typeof GenerateSummaryReportRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateSummaryReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateSummaryReportParams.Encoded | undefined; readonly payload: typeof GenerateSummaryReportRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate a weekly report
*
* Weekly report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "generateWeeklyReport": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateWeeklyReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateWeeklyReportParams.Encoded | undefined; readonly payload: typeof GenerateWeeklyReportRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GenerateWeeklyReportPathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GenerateWeeklyReportParams.Encoded | undefined; readonly payload: typeof GenerateWeeklyReportRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Get all my shared reports
*
* Gets all shared reports for current user on given workspace
*/
readonly "getSharedReportsV1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetSharedReportsV1PathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetSharedReportsV1Params.Encoded | undefined; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetSharedReportsV1PathParams.Encoded)["workspaceId"], options: { readonly params?: typeof GetSharedReportsV1Params.Encoded | undefined; readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Create a shared report
*
* Saves shared report with name, options and report filter.
*
* Shared report data on FREE subscription plan is limited to a maximum interval length of one month (31 days).
*/
readonly "saveSharedReportV1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SaveSharedReportV1PathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SaveSharedReportV1RequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof SaveSharedReportV1PathParams.Encoded)["workspaceId"], options: { readonly payload: typeof SaveSharedReportV1RequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Update a shared report
*
* Updates shared report name and/or options
*/
readonly "updateSharedReportV1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateSharedReportV1PathParams.Encoded)["workspaceId"], id: (typeof UpdateSharedReportV1PathParams.Encoded)["id"], options: { readonly payload: typeof UpdateSharedReportV1RequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof UpdateSharedReportV1PathParams.Encoded)["workspaceId"], id: (typeof UpdateSharedReportV1PathParams.Encoded)["id"], options: { readonly payload: typeof UpdateSharedReportV1RequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Delete a shared report
*/
readonly "deleteSharedReportV1": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteSharedReportV1PathParams.Encoded)["workspaceId"], id: (typeof DeleteSharedReportV1PathParams.Encoded)["id"], options: { readonly config: Config }): Effect.Effect<WithOptionalResponse<void, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof DeleteSharedReportV1PathParams.Encoded)["workspaceId"], id: (typeof DeleteSharedReportV1PathParams.Encoded)["id"], options: { readonly config?: Config | undefined } | undefined): Effect.Effect<WithOptionalResponse<void, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
  /**
* Generate an audit log report
*/
readonly "getAuditLogs": {
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAuditLogsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetAuditLogsRequestJson.Encoded; readonly config: Config }): Effect.Effect<WithOptionalResponse<GetAuditLogs200, Config>, E | HttpClientError.HttpClientError | SchemaError, R>;
    <Config extends OperationConfig | undefined = undefined>(workspaceId: (typeof GetAuditLogsPathParams.Encoded)["workspaceId"], options: { readonly payload: typeof GetAuditLogsRequestJson.Encoded; readonly config?: Config | undefined }): Effect.Effect<WithOptionalResponse<GetAuditLogs200, Config | undefined>, E | HttpClientError.HttpClientError | SchemaError, R>;
  }
}

export interface ClockifyApiError<Tag extends string, E> {
  readonly _tag: Tag
  readonly request: HttpClientRequest.HttpClientRequest
  readonly response: HttpClientResponse.HttpClientResponse
  readonly cause: E
}

class ClockifyApiErrorImpl extends Data.Error<{
  _tag: string
  cause: any
  request: HttpClientRequest.HttpClientRequest
  response: HttpClientResponse.HttpClientResponse
}> {}

export const ClockifyApiError = <Tag extends string, E>(
  tag: Tag,
  cause: E,
  response: HttpClientResponse.HttpClientResponse,
): ClockifyApiError<Tag, E> =>
  new ClockifyApiErrorImpl({
    _tag: tag,
    cause,
    response,
    request: response.request,
  }) as any

// Published components retained independently of endpoint reachability.
export type FeaturePlan = { readonly "addonSubscriptionPlan"?: "FREE" | "BASIC" | "STANDARD" | "PRO" | "ENTERPRISE", readonly "featurePermissions"?: globalThis.ReadonlyArray<"ACTIVITY_MONITORING" | "ADD_TIME_FOR_OTHERS" | "ADMIN_PANEL" | "ALERTS" | "APPROVAL" | "AUDIT_LOG" | "AUTOMATIC_LOCK" | "BRANDED_REPORTS" | "BULK_EDIT" | "CUSTOM_FIELDS" | "CUSTOM_REPORTING" | "CUSTOM_ROLES" | "CUSTOM_SUBDOMAIN" | "CREATION_PERMISSIONS" | "DECIMAL_FORMAT" | "DISABLE_MANUAL_MODE" | "EDIT_MEMBER_PROFILE" | "EXCLUDE_NON_BILLABLE_FROM_ESTIMATE" | "EXPENSES" | "FILE_IMPORT" | "TIMESHEET_IMPORT" | "USER_IMPORT" | "HIDE_PAGES" | "HISTORIC_RATES" | "INVOICING" | "INVOICE_EMAILS" | "INVOICE_REMINDERS" | "LABOR_COST" | "LOCATIONS" | "MANAGER_ROLE" | "MULTI_FACTOR_AUTHENTICATION" | "PROJECT_BUDGET" | "PROJECT_TEMPLATES" | "GRANT_PROJECT_MANAGER_ROLE" | "PRIVATE_PROJECT_ACCESS" | "DEFAULT_BILLABLE_PROJECT" | "QUICKBOOKS_INTEGRATION" | "RECURRING_ESTIMATES" | "RECURRING_INVOICES" | "REQUIRED_FIELDS" | "SCHEDULED_REPORTS" | "SCHEDULING" | "SCHEDULING_BILLABLE_AND_COST_AMOUNT" | "SCREENSHOTS" | "SSO" | "SUMMARY_ESTIMATE" | "TARGETS_AND_REMINDERS" | "TASK_RATES" | "TASK_COST_RATES" | "TASK_HOURLY_RATES" | "TIME_OFF" | "TOIL" | "UNLIMITED_REPORTS" | "USER_CUSTOM_FIELDS" | "WHO_CAN_CHANGE_TIMEENTRY_BILLABILITY" | "BREAKS" | "KIOSK_SESSION_DURATION" | "KIOSK_PIN_REQUIRED" | "WHO_CAN_SEE_ALL_TIME_ENTRIES" | "WHO_CAN_SEE_PROJECT_STATUS" | "WHO_CAN_SEE_PUBLIC_PROJECTS_ENTRIES" | "WHO_CAN_SEE_TEAMS_DASHBOARD" | "WORKSPACE_LOCK_TIMEENTRIES" | "WORKSPACE_TIME_AUDIT" | "WORKSPACE_TIME_ROUNDING" | "KIOSK" | "KIOSK_SIX_DIGIT_PIN" | "KIOSK_QR_CODE" | "KIOSK_PHOTO_CAPTURE" | "LIMITED_USERS" | "FORECASTING" | "TIME_TRACKING" | "ATTENDANCE_REPORT" | "WEEKLY_OVERTIME_CALCULATION_PERIOD" | "MONTHLY_OVERTIME_CALCULATION_PERIOD" | "WORKSPACE_TRANSFER" | "FAVORITE_ENTRIES" | "SPLIT_TIME_ENTRY" | "CLIENT_CURRENCY" | "SCHEDULING_FORECASTING" | "SCIM" | "UNLIMITED_USER_SEATS" | "BILLABLE_HOURS" | "PROJECT_ESTIMATE" | "CSV_EXPORT" | "XLSX_EXPORT" | "ONE_MONTH_RANGE_REPORTS" | "ONE_YEAR_RANGE_REPORTS" | "SHARED_REPORTS" | "TIME_ENTRY_ROUNDING">, readonly "legacy"?: boolean, readonly "paidPlan"?: boolean, readonly "regionalAllowed"?: boolean, readonly "weight"?: number }
export const FeaturePlan = Schema.Struct({ "addonSubscriptionPlan": Schema.optionalKey(Schema.Literals(["FREE", "BASIC", "STANDARD", "PRO", "ENTERPRISE"])), "featurePermissions": Schema.optionalKey(Schema.Array(Schema.Literals(["ACTIVITY_MONITORING", "ADD_TIME_FOR_OTHERS", "ADMIN_PANEL", "ALERTS", "APPROVAL", "AUDIT_LOG", "AUTOMATIC_LOCK", "BRANDED_REPORTS", "BULK_EDIT", "CUSTOM_FIELDS", "CUSTOM_REPORTING", "CUSTOM_ROLES", "CUSTOM_SUBDOMAIN", "CREATION_PERMISSIONS", "DECIMAL_FORMAT", "DISABLE_MANUAL_MODE", "EDIT_MEMBER_PROFILE", "EXCLUDE_NON_BILLABLE_FROM_ESTIMATE", "EXPENSES", "FILE_IMPORT", "TIMESHEET_IMPORT", "USER_IMPORT", "HIDE_PAGES", "HISTORIC_RATES", "INVOICING", "INVOICE_EMAILS", "INVOICE_REMINDERS", "LABOR_COST", "LOCATIONS", "MANAGER_ROLE", "MULTI_FACTOR_AUTHENTICATION", "PROJECT_BUDGET", "PROJECT_TEMPLATES", "GRANT_PROJECT_MANAGER_ROLE", "PRIVATE_PROJECT_ACCESS", "DEFAULT_BILLABLE_PROJECT", "QUICKBOOKS_INTEGRATION", "RECURRING_ESTIMATES", "RECURRING_INVOICES", "REQUIRED_FIELDS", "SCHEDULED_REPORTS", "SCHEDULING", "SCHEDULING_BILLABLE_AND_COST_AMOUNT", "SCREENSHOTS", "SSO", "SUMMARY_ESTIMATE", "TARGETS_AND_REMINDERS", "TASK_RATES", "TASK_COST_RATES", "TASK_HOURLY_RATES", "TIME_OFF", "TOIL", "UNLIMITED_REPORTS", "USER_CUSTOM_FIELDS", "WHO_CAN_CHANGE_TIMEENTRY_BILLABILITY", "BREAKS", "KIOSK_SESSION_DURATION", "KIOSK_PIN_REQUIRED", "WHO_CAN_SEE_ALL_TIME_ENTRIES", "WHO_CAN_SEE_PROJECT_STATUS", "WHO_CAN_SEE_PUBLIC_PROJECTS_ENTRIES", "WHO_CAN_SEE_TEAMS_DASHBOARD", "WORKSPACE_LOCK_TIMEENTRIES", "WORKSPACE_TIME_AUDIT", "WORKSPACE_TIME_ROUNDING", "KIOSK", "KIOSK_SIX_DIGIT_PIN", "KIOSK_QR_CODE", "KIOSK_PHOTO_CAPTURE", "LIMITED_USERS", "FORECASTING", "TIME_TRACKING", "ATTENDANCE_REPORT", "WEEKLY_OVERTIME_CALCULATION_PERIOD", "MONTHLY_OVERTIME_CALCULATION_PERIOD", "WORKSPACE_TRANSFER", "FAVORITE_ENTRIES", "SPLIT_TIME_ENTRY", "CLIENT_CURRENCY", "SCHEDULING_FORECASTING", "SCIM", "UNLIMITED_USER_SEATS", "BILLABLE_HOURS", "PROJECT_ESTIMATE", "CSV_EXPORT", "XLSX_EXPORT", "ONE_MONTH_RANGE_REPORTS", "ONE_YEAR_RANGE_REPORTS", "SHARED_REPORTS", "TIME_ENTRY_ROUNDING"])).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))), "legacy": Schema.optionalKey(Schema.Boolean), "paidPlan": Schema.optionalKey(Schema.Boolean), "regionalAllowed": Schema.optionalKey(Schema.Boolean), "weight": Schema.optionalKey(Schema.Number.annotate({ "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))) }).annotate({ "description": "Represents a feature plan type enum.", "identifier": "FeaturePlan" })
export type Feature = never
export const Feature = Schema.Never.annotate({ "identifier": "Feature" })
export type TimeApprovalSettingsDtoV1 = { readonly "approvalEnabled"?: boolean, readonly "approvalPeriod"?: "WEEKLY" | "SEMI_MONTHLY" | "MONTHLY", readonly "approvalRoles"?: globalThis.ReadonlyArray<"ADMIN" | "TEAM_MANAGER" | "PROJECT_MANAGER"> }
export const TimeApprovalSettingsDtoV1 = Schema.Struct({ "approvalEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether approval is enabled." })), "approvalPeriod": Schema.optionalKey(Schema.Literals(["WEEKLY", "SEMI_MONTHLY", "MONTHLY"]).annotate({ "description": "Represents the approval period." })), "approvalRoles": Schema.optionalKey(Schema.Array(Schema.Literals(["ADMIN", "TEAM_MANAGER", "PROJECT_MANAGER"]).annotate({ "description": "Represents the list of roles who can approve." })).annotate({ "description": "Represents the list of roles who can approve." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents the settings for time approval.", "identifier": "TimeApprovalSettingsDtoV1" })
export type AuditLogSettingsDtoV1 = { readonly "auditEnabled"?: boolean, readonly "clientAuditing"?: boolean, readonly "clientStartedRecording"?: string, readonly "expensesAuditing"?: boolean, readonly "expensesStartedRecording"?: string, readonly "projectAuditing"?: boolean, readonly "projectStartedRecording"?: string, readonly "tagAuditing"?: boolean, readonly "tagStartedRecording"?: string, readonly "timeEntryAuditing"?: boolean, readonly "timeEntryStartedRecording"?: string }
export const AuditLogSettingsDtoV1 = Schema.Struct({ "auditEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether auditlog is enabled." })), "clientAuditing": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether client auditing is enabled." })), "clientStartedRecording": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date the auditlog started recording client in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "expensesAuditing": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expenses auditing is enabled." })), "expensesStartedRecording": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date the auditlog started recording expenses in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "projectAuditing": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project auditing is enabled." })), "projectStartedRecording": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date the auditlog started recording project in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "tagAuditing": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether tag auditing is enabled." })), "tagStartedRecording": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date the auditlog started recording tag in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })), "timeEntryAuditing": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time entry auditing is enabled." })), "timeEntryStartedRecording": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the date the auditlog started recording time entry in yyyy-MM-ddThh:mm:ssZ format.", "format": "date-time" })) }).annotate({ "description": "Represents the settings for audit log.", "identifier": "AuditLogSettingsDtoV1" })
export type AutomaticLockDtoV1 = { readonly "changeDay"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "dayOfMonth"?: number, readonly "firstDay"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "olderThanPeriod"?: "DAYS" | "WEEKS" | "MONTHS", readonly "olderThanValue"?: number, readonly "type"?: "WEEKLY" | "MONTHLY" | "OLDER_THAN" }
export const AutomaticLockDtoV1 = Schema.Struct({ "changeDay": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "dayOfMonth": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents a day of month as integer.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "firstDay": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "olderThanPeriod": Schema.optionalKey(Schema.Literals(["DAYS", "WEEKS", "MONTHS"]).annotate({ "description": "Represents a time entry automatic lock period enum." })), "olderThanValue": Schema.optionalKey(Schema.Number.annotate({ "description": "Represents an integer as the criteria for locking time entries.", "format": "int32" }).check(Schema.isInt().annotate({ "expected": "an integer" }))), "type": Schema.optionalKey(Schema.Literals(["WEEKLY", "MONTHLY", "OLDER_THAN"]).annotate({ "description": "Represents a time entry automatic lock type enum." })) }).annotate({ "description": "Represents an automatic lock object.", "identifier": "AutomaticLockDtoV1" })
export type DefaultBreakEntitiesDtoV1 = { readonly "projectId"?: string, readonly "taskId"?: string }
export const DefaultBreakEntitiesDtoV1 = Schema.Struct({ "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the project id." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the task id." })) }).annotate({ "description": "Represents the default break entities.", "identifier": "DefaultBreakEntitiesDtoV1" })
export type BreakSettingsDtoV1 = { readonly "breaksEnabled"?: boolean, readonly "defaultBreakEntities"?: DefaultBreakEntitiesDtoV1 }
export const BreakSettingsDtoV1 = Schema.Struct({ "breaksEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether breaks is enabled." })), "defaultBreakEntities": Schema.optionalKey(DefaultBreakEntitiesDtoV1) }).annotate({ "description": "Represents the settings for breaks.", "identifier": "BreakSettingsDtoV1" })
export type CustomLabelsDtoV1 = { readonly "projectGroupingLabel"?: string, readonly "projectLabel"?: string, readonly "taskLabel"?: string }
export const CustomLabelsDtoV1 = Schema.Struct({ "projectGroupingLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project grouping label." })), "projectLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project label." })), "taskLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task label." })) }).annotate({ "description": "Represents the custom labels.", "identifier": "CustomLabelsDtoV1" })
export type EntityCreationPermission = never
export const EntityCreationPermission = Schema.Never.annotate({ "identifier": "EntityCreationPermission" })
export type EntityCreationPermissionsDtoV1 = { readonly "whoCanCreateProjectsAndClients"?: EntityCreationPermission, readonly "whoCanCreateTags"?: EntityCreationPermission, readonly "whoCanCreateTasks"?: EntityCreationPermission }
export const EntityCreationPermissionsDtoV1 = Schema.Struct({ "whoCanCreateProjectsAndClients": Schema.optionalKey(EntityCreationPermission), "whoCanCreateTags": Schema.optionalKey(EntityCreationPermission), "whoCanCreateTasks": Schema.optionalKey(EntityCreationPermission) }).annotate({ "description": "Represents an entity creation permission object.", "identifier": "EntityCreationPermissionsDtoV1" })
export type ExpenseApprovalSettingsDtoV1 = { readonly "approvalEnabled"?: boolean, readonly "approvalPeriod"?: "WEEKLY" | "SEMI_MONTHLY" | "MONTHLY", readonly "approvalRoles"?: globalThis.ReadonlyArray<"ADMIN" | "TEAM_MANAGER" | "PROJECT_MANAGER"> }
export const ExpenseApprovalSettingsDtoV1 = Schema.Struct({ "approvalEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether approval is enabled." })), "approvalPeriod": Schema.optionalKey(Schema.Literals(["WEEKLY", "SEMI_MONTHLY", "MONTHLY"]).annotate({ "description": "Represents the approval period." })), "approvalRoles": Schema.optionalKey(Schema.Array(Schema.Literals(["ADMIN", "TEAM_MANAGER", "PROJECT_MANAGER"]).annotate({ "description": "Represents the list of roles who can approve." })).annotate({ "description": "Represents the list of roles who can approve." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents the settings for expense approval.", "identifier": "ExpenseApprovalSettingsDtoV1" })
export type RoundDto = { readonly "minutes"?: string, readonly "round"?: string }
export const RoundDto = Schema.Struct({ "minutes": Schema.optionalKey(Schema.String), "round": Schema.optionalKey(Schema.String) }).annotate({ "description": "Represents a time rounding object.", "identifier": "RoundDto" })
export type SchedulingAssignmentCreators = "ADMINS" | "ADMINS_AND_PROJECT_MANAGERS" | "ANYONE" | "EVERYONE"
export const SchedulingAssignmentCreators = Schema.Literals(["ADMINS", "ADMINS_AND_PROJECT_MANAGERS", "ANYONE", "EVERYONE"]).annotate({ "description": "Represents the entity who can create assignments.", "identifier": "SchedulingAssignmentCreators" })
export type SchedulingSettingsDtoV1 = { readonly "canSeeBillableAndCostAmount"?: boolean, readonly "enabled"?: boolean, readonly "everyoneCanSeeAllAssignments"?: boolean, readonly "whoCanCreateAssignments"?: SchedulingAssignmentCreators }
export const SchedulingSettingsDtoV1 = Schema.Struct({ "canSeeBillableAndCostAmount": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether billable and cost amount are visible or not." })), "enabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether scheduling is enabled." })), "everyoneCanSeeAllAssignments": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether everyone can see all assignments." })), "whoCanCreateAssignments": Schema.optionalKey(SchedulingAssignmentCreators) }).annotate({ "description": "Represents the settings for scheduling.", "identifier": "SchedulingSettingsDtoV1" })
export type TimeOffDtoV1 = { readonly "active"?: boolean, readonly "regularUserCanSeeOtherUsersTimeOff"?: boolean, readonly "showDefaultPoliciesMessageToUsers"?: globalThis.ReadonlyArray<string> }
export const TimeOffDtoV1 = Schema.Struct({ "active": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time-off is active." })), "regularUserCanSeeOtherUsersTimeOff": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether regular user can see other user's time-off." })), "showDefaultPoliciesMessageToUsers": Schema.optionalKey(Schema.Array(Schema.String.annotate({ "description": "Represents the list of show default policies message to users." })).annotate({ "description": "Represents the list of show default policies message to users." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Represents the settings for time-off.", "identifier": "TimeOffDtoV1" })
export type WorkspaceSettingsDtoV1 = { readonly "activeBillableHours"?: boolean, readonly "adminOnlyPages"?: "PROJECT" | "TEAM" | "REPORTS", readonly "approvalSettings"?: TimeApprovalSettingsDtoV1, readonly "auditLogSettings"?: AuditLogSettingsDtoV1, readonly "automaticLock"?: AutomaticLockDtoV1, readonly "breakSettings"?: BreakSettingsDtoV1, readonly "canManagerEditUsersTime"?: boolean, readonly "canManagerLaunchKiosk"?: boolean, readonly "canSeeTimeSheet"?: boolean, readonly "canSeeTracker"?: boolean, readonly "companyAddress"?: string, readonly "currencyFormat"?: "CURRENCY_SPACE_VALUE" | "VALUE_SPACE_CURRENCY" | "CURRENCY_VALUE" | "VALUE_CURRENCY", readonly "customLabels"?: CustomLabelsDtoV1, readonly "decimalFormat"?: boolean, readonly "defaultBillableProjects"?: boolean, readonly "durationFormat"?: "FULL" | "COMPACT" | "DECIMAL", readonly "entityCreationPermissions"?: EntityCreationPermissionsDtoV1, readonly "expenseApprovalSettings"?: ExpenseApprovalSettingsDtoV1, readonly "expensesEnabled"?: boolean, readonly "favoriteEntriesEnabled"?: boolean, readonly "forceDescription"?: boolean, readonly "forceProjects"?: boolean, readonly "forceTags"?: boolean, readonly "forceTasks"?: boolean, readonly "highResolutionScreenshots"?: boolean, readonly "invoicingEnabled"?: boolean, readonly "isCostRateActive"?: boolean, readonly "isProjectPublicByDefault"?: boolean, readonly "kioskAuthType"?: "PIN_4_DIGITS" | "PIN_6_DIGITS" | "QR_CODE", readonly "kioskAutologinEnabled"?: boolean, readonly "kioskEnabled"?: boolean, readonly "kioskPhotoCaptureEnabled"?: boolean, readonly "kioskProjectsAndTasksEnabled"?: boolean, readonly "locationsEnabled"?: boolean, readonly "lockTimeEntries"?: string, readonly "lockTimeZone"?: string, readonly "multiFactorEnabled"?: boolean, readonly "numberFormat"?: "COMMA_PERIOD" | "PERIOD_COMMA" | "QUOTATION_MARK_PERIOD" | "SPACE_COMMA", readonly "onlyAdminsCanChangeBillableStatus"?: boolean, readonly "onlyAdminsCreateProject"?: boolean, readonly "onlyAdminsCreateTag"?: boolean, readonly "onlyAdminsCreateTask"?: boolean, readonly "onlyAdminsSeeAllTimeEntries"?: boolean, readonly "onlyAdminsSeeBillableRates"?: boolean, readonly "onlyAdminsSeeDashboard"?: boolean, readonly "onlyAdminsSeeProjectStatus"?: boolean, readonly "onlyAdminsSeePublicProjectsEntries"?: boolean, readonly "overtimeCalculationPeriod"?: "DAILY" | "WEEKLY" | "MONTHLY", readonly "projectFavorites"?: boolean, readonly "projectGroupingLabel"?: string, readonly "projectLabel"?: string, readonly "projectPickerSpecialFilter"?: boolean, readonly "round"?: RoundDto, readonly "schedulingEnabled"?: boolean, readonly "schedulingSettings"?: SchedulingSettingsDtoV1, readonly "screenshotsEnabled"?: boolean, readonly "taskBillableEnabled"?: boolean, readonly "taskLabel"?: string, readonly "taskRateEnabled"?: boolean, readonly "timeApprovalEnabled"?: boolean, readonly "timeOff"?: TimeOffDtoV1, readonly "timeRoundingInReports"?: boolean, readonly "timeTrackingMode"?: "DEFAULT" | "STOPWATCH_ONLY", readonly "timeViewMode"?: "TIME_SENSITIVE_VIEW" | "AGGREGATED_TIME_VIEW", readonly "trackTimeDownToSecond"?: boolean, readonly "weekStart"?: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY", readonly "whitelistedForAggregateView"?: boolean, readonly "workCapacity"?: string, readonly "workingDays"?: globalThis.ReadonlyArray<"MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY"> }
export const WorkspaceSettingsDtoV1 = Schema.Struct({ "activeBillableHours": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether billable hours is active." })), "adminOnlyPages": Schema.optionalKey(Schema.Literals(["PROJECT", "TEAM", "REPORTS"]).annotate({ "description": "Represents a unique list of protected page enums." })), "approvalSettings": Schema.optionalKey(TimeApprovalSettingsDtoV1), "auditLogSettings": Schema.optionalKey(AuditLogSettingsDtoV1), "automaticLock": Schema.optionalKey(AutomaticLockDtoV1), "breakSettings": Schema.optionalKey(BreakSettingsDtoV1), "canManagerEditUsersTime": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether manager can edit user's time." })), "canManagerLaunchKiosk": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether manager can launch kiosk." })), "canSeeTimeSheet": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether timesheets are visible or not." })), "canSeeTracker": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time trackers are visible or not." })), "companyAddress": Schema.optionalKey(Schema.String.annotate({ "description": "Represents the company address." })), "currencyFormat": Schema.optionalKey(Schema.Literals(["CURRENCY_SPACE_VALUE", "VALUE_SPACE_CURRENCY", "CURRENCY_VALUE", "VALUE_CURRENCY"]).annotate({ "description": "Represents a clockify currency format enum." })), "customLabels": Schema.optionalKey(CustomLabelsDtoV1), "decimalFormat": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Set decimalFormat alongside trackTimeDownToSecond to manage Time Duration Format as explained in class description" })), "defaultBillableProjects": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether projects are billable by default." })), "durationFormat": Schema.optionalKey(Schema.Literals(["FULL", "COMPACT", "DECIMAL"]).annotate({ "description": "Represents a clockify duration format enum. Used to set Duration format instead of setting decimalFormat and trackTimeDownToSecond." })), "entityCreationPermissions": Schema.optionalKey(EntityCreationPermissionsDtoV1), "expenseApprovalSettings": Schema.optionalKey(ExpenseApprovalSettingsDtoV1), "expensesEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expenses is enabled." })), "favoriteEntriesEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether favorite entries is enabled." })), "forceDescription": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether description are forced or not." })), "forceProjects": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether projects are forced or not." })), "forceTags": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether tags are forced or not." })), "forceTasks": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether tasks are forced or not." })), "highResolutionScreenshots": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether high resolution screenshots is enabled." })), "invoicingEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether invoicing is enabled." })), "isCostRateActive": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether cost rate is active." })), "isProjectPublicByDefault": Schema.optionalKey(Schema.Boolean), "kioskAuthType": Schema.optionalKey(Schema.Literals(["PIN_4_DIGITS", "PIN_6_DIGITS", "QR_CODE"]).annotate({ "description": "Represents a kiosk authentication type enum." })), "kioskAutologinEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether auto login in kiosk is enabled." })), "kioskEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether kiosk is enabled." })), "kioskPhotoCaptureEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether photo capture in kiosk is enabled." })), "kioskProjectsAndTasksEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether projects and tasks in kiosk is enabled." })), "locationsEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether locations is enabled." })), "lockTimeEntries": Schema.optionalKey(Schema.String), "lockTimeZone": Schema.optionalKey(Schema.String), "multiFactorEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether two-factor authentication is enabled or not." })), "numberFormat": Schema.optionalKey(Schema.Literals(["COMMA_PERIOD", "PERIOD_COMMA", "QUOTATION_MARK_PERIOD", "SPACE_COMMA"]).annotate({ "description": "Represents a clockify number format enum." })), "onlyAdminsCanChangeBillableStatus": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can change billable status." })), "onlyAdminsCreateProject": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can create projects." })), "onlyAdminsCreateTag": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can create tags." })), "onlyAdminsCreateTask": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can create task." })), "onlyAdminsSeeAllTimeEntries": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can see all time entries." })), "onlyAdminsSeeBillableRates": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can see billable rates." })), "onlyAdminsSeeDashboard": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can see dashboard." })), "onlyAdminsSeeProjectStatus": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can see project status." })), "onlyAdminsSeePublicProjectsEntries": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether only admins can see public project entries." })), "overtimeCalculationPeriod": Schema.optionalKey(Schema.Literals(["DAILY", "WEEKLY", "MONTHLY"]).annotate({ "description": "Represents the overtime calculation period." })), "projectFavorites": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project favorites are allowed." })), "projectGroupingLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project grouping label." })), "projectLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project label." })), "projectPickerSpecialFilter": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether project picker special filter is enabled." })), "round": Schema.optionalKey(RoundDto), "schedulingEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether scheduling is enabled." })), "schedulingSettings": Schema.optionalKey(SchedulingSettingsDtoV1), "screenshotsEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether screenshots is enabled." })), "taskBillableEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether task billable is enabled." })), "taskLabel": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task label." })), "taskRateEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether task rate is enabled." })), "timeApprovalEnabled": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time approval is enabled." })), "timeOff": Schema.optionalKey(TimeOffDtoV1), "timeRoundingInReports": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time rounding is enabled in reports." })), "timeTrackingMode": Schema.optionalKey(Schema.Literals(["DEFAULT", "STOPWATCH_ONLY"]).annotate({ "description": "Represents a time tracking mode enum." })), "timeViewMode": Schema.optionalKey(Schema.Literals(["TIME_SENSITIVE_VIEW", "AGGREGATED_TIME_VIEW"]).annotate({ "description": "Represents the time view mode." })), "trackTimeDownToSecond": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether time tracking is seconds-accurate. This is now deprecated and durationFormat can now be used to manage Time Duration Format." })), "weekStart": Schema.optionalKey(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a day of the week." })), "whitelistedForAggregateView": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether whitelisted for aggregate view." })), "workCapacity": Schema.optionalKey(Schema.String.annotate({ "description": "ISO 8601 duration format" })), "workingDays": Schema.optionalKey(Schema.Array(Schema.Literals(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]).annotate({ "description": "Represents a list of working days." })).annotate({ "description": "Represents a list of working days." }).check(Schema.isUnique().annotate({ "expected": "an array with unique items" }))) }).annotate({ "description": "Workspace settings also include Time Duration Format settings.\n\nSetting Time Duration Format by changing the boolean fields\ndecimalFormat and trackTimeDownToSecond is now deprecated.\n\nTime Duration Format can be set by durationFormat enum field.\n\nThree different Time Duration modes will still map the boolean fields:\n\n    1. Full (hh:mm:ss) -> decimalFormat = false, trackTimeDownToSecond = true,\n\n    2. Compact (h:mm) -> decimalFormat = false, trackTimeDownToSecond = false,\n\n    3. Decimal (h:hh) -> decimalFormat = true, trackTimeDownToSecond = true\n\n", "identifier": "WorkspaceSettingsDtoV1" })
export type CreateExpenseV1Request = { readonly "amount": number, readonly "billable"?: boolean, readonly "categoryId": string, readonly "date": string, readonly "file": string, readonly "notes"?: string, readonly "projectId": string, readonly "taskId"?: string, readonly "userId": string }
export const CreateExpenseV1Request = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an expense amount as the double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isLessThanOrEqualTo(92233720368547760).annotate({ "expected": "a value less than or equal to 92233720368547760" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }), "date": Schema.String.annotate({ "description": "Provides a valid yyyy-MM-ddThh:mm:ssZ format date.", "format": "date-time" }), "file": Schema.String.annotate({ "format": "binary" }), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "projectId": Schema.String.annotate({ "description": "Represents a project identifier across the system." }), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "CreateExpenseV1Request" })
export type UpdateExpenseV1Request = { readonly "amount": number, readonly "billable"?: boolean, readonly "categoryId": string, readonly "changeFields": globalThis.ReadonlyArray<"USER" | "DATE" | "PROJECT" | "TASK" | "CATEGORY" | "NOTES" | "AMOUNT" | "BILLABLE" | "FILE">, readonly "date": string, readonly "file": string, readonly "notes"?: string, readonly "projectId"?: string, readonly "taskId"?: string, readonly "userId": string }
export const UpdateExpenseV1Request = Schema.Struct({ "amount": Schema.Number.annotate({ "description": "Represents an expense amount as the double data type.", "format": "double" }).check(Schema.isFinite().annotate({ "expected": "a finite number" })).check(Schema.isGreaterThanOrEqualTo(0).annotate({ "expected": "a value greater than or equal to 0" })).check(Schema.isLessThanOrEqualTo(92233720368547760).annotate({ "expected": "a value less than or equal to 92233720368547760" })), "billable": Schema.optionalKey(Schema.Boolean.annotate({ "description": "Indicates whether expense is billable or not." })), "categoryId": Schema.String.annotate({ "description": "Represents a category identifier across the system." }), "changeFields": Schema.Array(Schema.Literals(["USER", "DATE", "PROJECT", "TASK", "CATEGORY", "NOTES", "AMOUNT", "BILLABLE", "FILE"]).annotate({ "description": "Represents a list of expense change fields." })).annotate({ "description": "Represents a list of expense change fields." }), "date": Schema.String.annotate({ "description": "Provides a valid yyyy-MM-ddThh:mm:ssZ format date.", "format": "date-time" }), "file": Schema.String.annotate({ "format": "binary" }), "notes": Schema.optionalKey(Schema.String.annotate({ "description": "Represents notes for an expense." }).check(Schema.isMinCodePoints(0).annotate({ "expected": "a string with at least 0 code points" })).check(Schema.isMaxCodePoints(3000).annotate({ "expected": "a string with at most 3000 code points" }))), "projectId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a project identifier across the system." })), "taskId": Schema.optionalKey(Schema.String.annotate({ "description": "Represents a task identifier across the system." })), "userId": Schema.String.annotate({ "description": "Represents a user identifier across the system." }).check(Schema.isMinLength(1).annotate({ "expected": "a value with a length of at least 1" })) }).annotate({ "identifier": "UpdateExpenseV1Request" })
