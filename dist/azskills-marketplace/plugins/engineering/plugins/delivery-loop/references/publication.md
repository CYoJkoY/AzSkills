# Public metadata and contributor attribution

Delivery metadata is visible to the repository's users and may become permanent
history. Keep it free of AI service identity and configuration, and keep automated
identities out of the contributor graph.

## Prohibited content

- AI provider, product, model, agent, or bot names and identifiers.
- API keys, access tokens, authorization values, endpoint URLs, proxy addresses,
  provider/model configuration, and equivalent service details.
- Authorship or review claims that identify AI assistance, generation, or an
  internal review engine.
- AI or bot identities in Git author/committer fields, contributor trailers,
  the GitHub publisher account, or pull request author records.

Human authorship and co-authorship remain valid. Keep local reviewer and engine
identifiers in the review record; the public review report carries the findings,
evidence, and score without those identities.

## Enforcement points

| Publication path | Checks before the write |
| :--- | :--- |
| `azflow issue`, automatic issue creation in `claim`/`pr`/`ship` | Title, body, labels, and authenticated GitHub user account |
| `azflow commit` | Message and effective Git author/committer; inspect the recorded commit after creation |
| `azflow push`, automatic push after commit, and push in `pr` | Every outgoing commit identity and message from configured base to branch head |
| `azflow pr` | Branch history, title, body, publisher account, and public review comment |
| `azflow review`, `review-post`, and ship repair | Review report before posting; human publisher account |
| PR edits and `ready` | Existing PR author and visible metadata plus human publisher account |
| `azflow ship` | PR author/title/body/head/base/labels, complete outgoing branch history, exact reviewed head, merge title/body, and human publisher account |
| Issue close and close comment | Comment content and human publisher account |

Checks reject invalid content without echoing it. Content and identity failures
stop before the corresponding write. Direct issue/PR creation, manual merge, and
free-form review comments remain blocked by the delivery guard in an initialized
project. Fix the source metadata or account, then retry with `azflow`.

## Regression coverage

`plugins/delivery-loop/tests/message.test.ts` exercises prohibited identity,
credential, endpoint, and attribution values as well as ordinary human credit.
`plugins/delivery-loop/tests/cli.test.ts` checks that issue/PR writes, commits,
push retries, review posting, and merge stop when metadata or effective identity
is contaminated.
