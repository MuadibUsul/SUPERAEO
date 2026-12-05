# Content remediation

Use **Content remediation** in a project to review gaps from its audit and sampling data. Select a gap and channel, review the draft and sources, then approve or reject it. The reviewer sees the destination link before approval. The workflow keeps the recorded publication URL, link verification and follow-up questions with the draft. A publication linked to a completed source run can prefill matching questions and the recorded sampling settings for a targeted retest.

| Destination | After approval |
| --- | --- |
| WordPress | Publish on the configured, authorized site using its REST API. Check the publicly readable post for the selected link. |
| Discourse | Create one topic in the configured, authorized category using its REST API. Check the publicly readable post for the selected link. |
| Reddit and other forums | Provide the approved text for a community member to post where permitted. Record the resulting permalink after posting. Links recorded this way are marked unverified. |
| Wikipedia | Prepare a source worksheet for editorial review. Check independent sources and the applicable Wikipedia edition’s guidance on conflicts of interest. |

For a public forum, review the specific community rules and disclose your affiliation where relevant. Reddit requires approval for API access and has separate terms for commercial use. English Wikipedia restricts adding generative AI text and directs editors with a conflict of interest toward disclosed edit requests. [Reddit Developer Terms](https://redditinc.com/policies/developer-terms), [Reddit spam policy](https://support.reddithelp.com/hc/en-us/articles/360043504051-Spam), [Wikipedia AI policy](https://en.wikipedia.org/wiki/Wikipedia:Large_language_models), [Wikipedia conflict-of-interest guidance](https://en.wikipedia.org/wiki/Wikipedia:Conflict_of_interest).

## Enable automatic publishing

Set the server environment variable `CONTENT_PUBLISH_DESTINATIONS` to a JSON object keyed by CIP project ID. Configure only destinations where that project is authorized to publish.

```json
{
  "cip-project-id": {
    "wordpress": {
      "baseUrl": "https://www.example.com",
      "username": "content-editor",
      "applicationPassword": "<server secret>"
    },
    "discourse": {
      "baseUrl": "https://forum.example.com",
      "apiUsername": "content-editor",
      "apiKey": "<server secret>",
      "categoryId": 12
    }
  }
}
```

Set the variable through the deployment secret store and restart the web service. Use a dedicated publishing account with access to the approved site or category. WordPress uses an application password over HTTPS. Discourse uses an API key and publishing username. [WordPress authentication](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/), [Discourse API](https://docs.discourse.org/).

If a platform rejects the request, fix the cause before retrying. If the publication outcome is unknown, inspect the destination and record the permalink if the post exists. Link verification checks publicly readable API output. A link on a gated post, an editor-supplied permalink, and a link that was unavailable during the check remain unverified.
