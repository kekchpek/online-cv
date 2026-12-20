# Nikolai Selivanov · Unity portfolio

[Portfolio](https://kekchpek.github.io/online-cv/) · [Experience](https://kekchpek.github.io/online-cv/experience/) · [Games](https://kekchpek.github.io/online-cv/projects/) · [Open source](https://kekchpek.github.io/online-cv/open-source/) · [Play Smith Clicker](https://kekchpek.github.io/online-cv/games/smith-clicker/)

GitHub Pages publishes the root of `master`. Each page has its own `index.html`. The shared styles, scripts, artwork and downloadable CV live in `assets/`. Keep links relative so the site works under `/online-cv/`.

To preview the site and game locally, run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository root and visit [localhost](http://127.0.0.1:8000/).

## Updating Smith Clicker

The Unity project lives separately. The published build used Unity 6000.2.14f1 and a temporary copy of the project. Apply these settings again when exporting from the original project.

1. Select the Web platform, Gzip compression and **Decompression Fallback**. Leave threads and hashed filenames off.
2. Enable **Read/Write** on the `GoblinMerchantBody` and `GoblinMerchantHead` models. Keep the `GoblinMerchantEyes` mesh readable too.
3. Keep the capsule collider in the player build. Merge this entry into the Unity project's `Assets/link.xml`.

   ```xml
   <linker>
     <assembly fullname="UnityEngine.PhysicsModule">
       <type fullname="UnityEngine.CapsuleCollider" preserve="all" />
     </assembly>
   </linker>
   ```

4. Export to a folder named `Web` outside this repository. Copy the four generated `Web.*` files from its `Build/` folder to [games/smith-clicker/Build/](games/smith-clicker/Build/). Keep the [custom player page](games/smith-clicker/index.html) and update its `productVersion`.
5. Test a hammer strike by holding and releasing Space. Check the merchant after unlocking steel. If the download size changes, update the labels on the home and projects pages.
