---
"@omnidotdev/providers": minor
---

Share one resource with a person instead of adding them to the whole workspace. The Warden authz provider gains `grantShare`, `revokeShare` and `listShares`, which call Warden's share routes with the signed-in user's token so Warden only lets an admin of the resource share it, and `listObjects`, which returns the ids of the resources of a type a user can reach (for "Shared with you" lists). Grants can expire. `WARDEN_RELATIONS` gains `keystone_site` (`admin`, `editor`, `viewer`), the first shareable type, and `WARDEN_SHAREABLE_TYPES` and `WARDEN_SHARE_RELATIONS` name what can be shared. Permission checks now send the current time, which an expiring grant needs to be honored until it ends
