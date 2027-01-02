---
"@knpkv/jira-api-client": major
"@knpkv/jira-cli": patch
"@knpkv/jira-clockify": patch
---

Update the generated Schema-backed Jira API client.

Release: major (12 breaking, 71 additions).

Breaking:

- removed property defaultValue at `#/components/schemas/AddIssueTypesToContext`
- removed enum member com.atlassian.servicedesk:simplified-it-service-management-operations at `#/components/schemas/CreateProjectDetails/properties/projectTemplateKey`
- property userFilter became optional at `#/components/schemas/CustomFieldContextDefaultValueForgeUserField`
- removed property defaultValues at `#/components/schemas/CustomFieldContextDefaultValuesUpdate`
- added required property contexts at `#/components/schemas/CustomFieldContextDefaultValuesUpdate`
- property userFilter became optional at `#/components/schemas/CustomFieldContextSingleUserPickerDefaults`
- reference changed from #/components/schemas/CustomFieldContextDefaultValue to an inline schema at `#/components/schemas/IssueTypeDefaultValue/properties/value`
- removed property contextId at `#/components/schemas/IssueTypeDefaultValueUpdate`
- reference changed from #/components/schemas/CustomFieldContextDefaultValue to an inline schema at `#/components/schemas/IssueTypeDefaultValueUpdate/properties/value`
- removed property draft at `#/components/schemas/WorkflowId`
- and 2 more

Additions:

- added schema AgentSessionModelOption at `#/components/schemas`
- added schema AgentSessionModelSelection at `#/components/schemas`
- added schema AgentSessionPendingInteraction at `#/components/schemas`
- added schema AgentSessionPendingQuestion at `#/components/schemas`
- added schema AgentSessionQuestionOption at `#/components/schemas`
- added schema AgentSessionRepositories at `#/components/schemas`
- added schema AgentSessionRepositoriesAgent at `#/components/schemas`
- added schema AgentSessionRepositoryChoice at `#/components/schemas`
- added schema AgentSessionRepositorySearch at `#/components/schemas`
- added schema AgentSessionRepositorySelection at `#/components/schemas`
- and 61 more
