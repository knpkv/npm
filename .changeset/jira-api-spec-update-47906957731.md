---
"@knpkv/jira-api-client": major
"@knpkv/jira-cli": patch
"@knpkv/jira-clockify": patch
---

Update the generated Schema-backed Jira API client.

Release: major (6 breaking, 16 additions).

Breaking:

- removed property defaultValue at `#/components/schemas/AddIssueTypesToContext`
- property userFilter became optional at `#/components/schemas/CustomFieldContextDefaultValueForgeUserField`
- removed property defaultValues at `#/components/schemas/CustomFieldContextDefaultValuesUpdate`
- added required property contexts at `#/components/schemas/CustomFieldContextDefaultValuesUpdate`
- property userFilter became optional at `#/components/schemas/CustomFieldContextSingleUserPickerDefaults`
- removed property contextId at `#/components/schemas/IssueTypeDefaultValueUpdate`

Additions:

- added schema ContextDefaultValueUpdate at `#/components/schemas`
- added schema WorkflowChangeSummary at `#/components/schemas`
- added enum member AnySprintDates at `#/components/schemas/CreateSchedulingRequest/properties/inferredDates`
- added enum member AnySprintDates at `#/components/schemas/GetSchedulingResponse/properties/inferredDates`
- added property operation at `#/components/schemas/IssueTypeDefaultValueUpdate`
- added property displayUrlCSMHelpSeeker at `#/components/schemas/ServerInformation`
- added property changeSummary at `#/components/schemas/WorkflowDocumentDTO`
- added property changeSummary at `#/components/schemas/WorkflowHistoryItemDTO`
- added property changeSummary at `#/components/schemas/WorkflowUpdate`
- added response 400 at `#/paths/~1rest~1api~13~1field~1{fieldId}~1context~1defaultValues/get`
- and 6 more
