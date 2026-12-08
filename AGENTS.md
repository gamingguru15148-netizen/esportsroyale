<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep tournament metadata and private room credentials in separate write payloads; save them together through an admin-authorized transactional RPC so credentials never return to public tournament rows.
- Test tournament input mapping with Node's test runner executed by Bun; this checks private-field isolation and timestamp defaults without requiring browser or database fixtures.
