---
"@knpkv/clockify-api-client": major
---

Update the generated Clockify API client from the latest OpenAPI specification.

Release: major (9 breaking, 101 additions).

Breaking:

- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/CostRateDtoV1 at `#/components/schemas/MembershipDtoV1/properties/costRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/CostRateDtoV1 at `#/components/schemas/ProjectDtoImplV1/properties/costRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/HourlyRateDtoV1 at `#/components/schemas/ProjectDtoImplV1/properties/hourlyRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/CostRateDtoV1 at `#/components/schemas/ProjectDtoV1/properties/costRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/HourlyRateDtoV1 at `#/components/schemas/ProjectDtoV1/properties/hourlyRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/CostRateDtoV1 at `#/components/schemas/TaskDtoV1/properties/costRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/HourlyRateDtoV1 at `#/components/schemas/TaskDtoV1/properties/hourlyRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/CostRateDtoV1 at `#/components/schemas/TimeEntryWithRatesDtoV1/properties/costRate`
- reference changed from #/components/schemas/RateDtoV1 to #/components/schemas/HourlyRateDtoV1 at `#/components/schemas/TimeEntryWithRatesDtoV1/properties/hourlyRate`

Additions:

- added schema CostRateDtoV1 at `#/components/schemas`
- added property CUSTOM_ROLES at `#/components/schemas/Feature`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/ACTIVITY_MONITORING`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/ADD_TIME_FOR_OTHERS`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/ADMIN_PANEL`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/ALERTS`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/APPROVAL`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/ATTENDANCE_REPORT`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/AUDIT_LOG`
- added enum member CUSTOM_ROLES at `#/components/schemas/Feature/properties/AUTOMATIC_LOCK`
- and 91 more
