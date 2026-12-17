# Moshi App Store 评论：功能主题统计

由 `tally.mjs` 根据 `feature-mentions.json` 生成，勿手改。样本：187 条有文字的评论（去重后），平均 4.11 星，日期 2026-01-28 至 2026-11-28。一条评论可属于多个主题；同一条在同一主题里可以既是称赞又是请求。均分按提到该主题的所有评论算。来源以 apps.apple.com 网页 API 为主（各店面全部文字评论），RSS 当天只在 cn/es 有返回；只打分不写字的评分不在样本里（美国区 653 个评分里只有 87 条有文字；日本区 242 个评分、19 条文字），主题计数都是小数字，只看相对多少。主题归类由人读评论后手工标注，写在 feature-mentions.json。

| 主题 | 称赞 | 请求/抱怨 | 提及评论数 | 均分 |
|---|---|---|---|---|
| 定价、付费墙、授权设备数（非功能，单列供参考） | 11 | 24 | 35 | 3.20 |
| tmux / Herdr 会话集成 | 20 | 9 | 29 | 4.38 |
| Mosh 断线不掉、锁屏/切网后会话仍在 | 8 | 13 | 21 | 3.67 |
| 更新频繁、开发者响应快（非功能，单列供参考） | 18 | 2 | 20 | 4.65 |
| 连接设置（扫码配对、SSH 认证、Tailscale、中继） | 4 | 9 | 12 | 3.75 |
| 终端滚动（mosh/tmux 下回看输出） | 2 | 9 | 11 | 4.36 |
| 终端键盘工具栏与快捷键 | 2 | 9 | 11 | 4.00 |
| iPad 适配 | 2 | 8 | 10 | 3.80 |
| 多会话/多项目之间快速切换（Jump To、深链） | 5 | 4 | 9 | 4.22 |
| Chat View（把 agent 终端渲染成聊天界面） | 4 | 5 | 8 | 4.38 |
| 中日文输入与界面本地化 | 3 | 5 | 8 | 4.50 |
| 语音输入（本地 Whisper 听写） | 3 | 5 | 7 | 4.14 |
| moshi-hook 与各 agent 的集成、给 agent 的 setup skill | 4 | 4 | 7 | 4.29 |
| Diff 查看与文件浏览/上传下载 | 3 | 3 | 6 | 4.50 |
| agent 完成/需要介入时推送通知 | 3 | 2 | 5 | 4.40 |
| 主题、字体、图标等外观自定义 | 2 | 3 | 5 | 4.20 |
| 一眼看到各 agent 在做什么（活动卡片、进度） | 2 | 2 | 4 | 4.00 |
| 图片粘贴/附件 | 0 | 4 | 4 | 4.25 |
| 手机上批准权限请求 / 收件箱（inbox） | 1 | 2 | 3 | 4.33 |
| 隐私（数据是否经过 Moshi 服务器） | 1 | 2 | 3 | 3.33 |
| 用量/限额小组件、上下文百分比 | 1 | 2 | 2 | 5.00 |

## 定价、付费墙、授权设备数（非功能，单列供参考）

称赞 11，请求/抱怨 24。

> Everything I’ve wanted — Moshi + tmux + Kilo CLI is literally everything I have wanted from coding on the go. It’s so quick to jump into or between projects on my phone, then sit down at my desk and pick up where I left off. Whole also having notifications on my phone when agents need something. And they have a life… (id 13989209421, 5★, us)

> Great app, terrible license limitations — I love this app. So much in fact that I paid almost $300 for a lifetime pro license. Little did I know that they limit you to 3 devices. Dumb. I own multiple phones and tablets, and I want to be able to use the software I paid for on all of them. Instead I have to disconnect… (id 14780370732, 3★, us)

## tmux / Herdr 会话集成

称赞 20，请求/抱怨 9。接入用户自己的 tmux 或 Herdr 会话，而不是自建会话。

> Everything I’ve wanted — Moshi + tmux + Kilo CLI is literally everything I have wanted from coding on the go. It’s so quick to jump into or between projects on my phone, then sit down at my desk and pick up where I left off. Whole also having notifications on my phone when agents need something. And they have a life… (id 13989209421, 5★, us)

> 多tmux场景简直是灾难 — 两个tmux永远只会连到一个上面，需要重复退出app再进。轻度使用还可以，重度的话这价格不值。 (id 13838702039, 3★, cn)

## Mosh 断线不掉、锁屏/切网后会话仍在

称赞 8，请求/抱怨 13。

> 工作流无缝衔接，Chat View 越做越好 — 4 月初装上，试了一天就把月付换成了年付，现在是我手机上开得最勤的 App。 SSH / Mosh 连到自己的机器，tmux 会话该在哪还在哪。网络切换、锁屏再回来，会话都还在，不用重连也不用手动 attach。 Chat View 最近进步很大，易用性和性能都上了一个台阶。现在盯 agent 干到哪、要不要介入，基本都在这个界面里完成，不用再去翻终端原始输出。 作者迭代效率非常高。反馈过一个 Opus 5 上下文百分比算错 5 倍的问题，当天就回信并发版本修好了，还顺带推进了改进建议。 (id 14488820113, 5★, cn)

> Why use mosh when it disconnects more often than ssh??? — This app WAS great. It kept my sessions alive and handled flaky connections like a champ. That’s why we use mosh. Unfortunately over the last updates this is entirely gone. It regularly loses the state of the buffer causing it to be completely jumbled. Just m… (id 14522440439, 1★, us)

## 更新频繁、开发者响应快（非功能，单列供参考）

称赞 18，请求/抱怨 2。

> Delivers an awesome and feature rich experience — Moshi performs incredibly well, has a ton of helpful features, and has integrated and expanded my workflow to my iPad with Magic Keyboard + phone. It’s opened the door to a ton more productivity during periods when I’m away from my home setup, giving me many more opt… (id 14397691999, 5★, us)

> Freeze all the time — Clearly they did not test the app in bad Internet connection environment. Packed with useless functions but the core is so bad. Customer service is next to nothing. I want my money back (id 14297760031, 1★, gb)

## 连接设置（扫码配对、SSH 认证、Tailscale、中继）

称赞 4，请求/抱怨 9。

> Simple and effective — What a wonderful unheard of app! Is way more elegant than Termius for a simple tmux + mosh setup. It doesn’t hold the connection open in the background which saves battery. Auth with Tailscale even works, although it made me enter a password before trying to connect. That’s a bug — should allo… (id 13718245163, 5★, us)

> The QR code connection is not working properly — The QR code connection is not working properly (id 14428011747, 2★, us)

## 终端滚动（mosh/tmux 下回看输出）

称赞 2，请求/抱怨 9。

> Best Terminal app for Claude Code users — Those of you who code extensively from their phone will know how annoying the mosh scroll bug is. This app solves that problem completely! It also includes other features that Termius doesn’t have such as file upload. Overall, it feels like this app was made by someone who a… (id 13857402582, 5★, us)

> Amazing! — Great app, I can now direct Claude from the toilet! Feature request: would love if there were an easy way to backspace. Also scroll upwards in the window (on tmux). The swipe up/down cycles through the previous commands in Claude. (id 13739129494, 5★, us)

## 终端键盘工具栏与快捷键

称赞 2，请求/抱怨 9。

> iPhone開発できるスマホ開発はこれ！ — スマホで通勤中に開発ができる環境を整えようと調べていたらこちらに行きつきました。自宅MacにTmux,Tailscale,MoshをいれてSSHで初回認証させるようにしておけば簡単にVPNでアクセスできます。 Termiusを使っていましたが日本語入力がおかしかったのですが、こちらに変えたら良くなったのと、claudeやctrlなどショートカットごプリセットされているので呼び出しに便利。 TmuxをMac側で起動しておかないとclaudeの起動時認証が通らないので注意(やり方あるかもですが) 2026.1月末にリリースされたばかりの新規アプリですがかなり使えます。 これから使ってい… (id 13721009334, 5★, jp)

> Nice for vibe coding — I like it but can you make the black bar above the keyboard customizable. Not having arrows left and right is annoying, and I want / too. Tab doesn’t work as expected (id 13699078462, 5★, us)

## iPad 适配

称赞 2，请求/抱怨 8。

> Delivers an awesome and feature rich experience — Moshi performs incredibly well, has a ton of helpful features, and has integrated and expanded my workflow to my iPad with Magic Keyboard + phone. It’s opened the door to a ton more productivity during periods when I’m away from my home setup, giving me many more opt… (id 14397691999, 5★, us)

> excellent: please release for iPad! — well-thought out and pleasant app to use. would love to have it on my ipad too. (id 13740665326, 5★, us)

## 多会话/多项目之间快速切换（Jump To、深链）

称赞 5，请求/抱怨 4。

> Everything I’ve wanted — Moshi + tmux + Kilo CLI is literally everything I have wanted from coding on the go. It’s so quick to jump into or between projects on my phone, then sit down at my desk and pick up where I left off. Whole also having notifications on my phone when agents need something. And they have a life… (id 13989209421, 5★, us)

> 多tmux场景简直是灾难 — 两个tmux永远只会连到一个上面，需要重复退出app再进。轻度使用还可以，重度的话这价格不值。 (id 13838702039, 3★, cn)

## Chat View（把 agent 终端渲染成聊天界面）

称赞 4，请求/抱怨 5。

> Phenomenal — Been using this app for quite some time. For working with agents and handling mosh sessions through herdr this thing is truly amazing. The chat view is the cherry on top. Thanks for all the work and keep it up! Sub is definitely worth every penny!! (id 14625006667, 5★, us)

> Essential Claude Companion — After getting frustrated with the Claude Code Remote sessions constantly disconnecting / dropping I was looking into alternatives and was delighted to find this app. Appreciate the constant updates, smooth interface and painless way to work remotely with Claude Code. My only wish: the ch… (id 14058409213, 5★, us)

## 中日文输入与界面本地化

称赞 3，请求/抱怨 5。

> iPhone開発できるスマホ開発はこれ！ — スマホで通勤中に開発ができる環境を整えようと調べていたらこちらに行きつきました。自宅MacにTmux,Tailscale,MoshをいれてSSHで初回認証させるようにしておけば簡単にVPNでアクセスできます。 Termiusを使っていましたが日本語入力がおかしかったのですが、こちらに変えたら良くなったのと、claudeやctrlなどショートカットごプリセットされているので呼び出しに便利。 TmuxをMac側で起動しておかないとclaudeの起動時認証が通らないので注意(やり方あるかもですが) 2026.1月末にリリースされたばかりの新規アプリですがかなり使えます。 これから使ってい… (id 13721009334, 5★, jp)

> 日本語文字化け — 日本語のターミナルを表示すると文字化けで読めない。英語でも使えるけどこれさえできれば最強アプリなので、ぜひ対応してください (id 13743500621, 3★, jp)

## 语音输入（本地 Whisper 听写）

称赞 3，请求/抱怨 5。

> It’s awesome — If you’re looking for a mosh client, download this. It’s been a game changer. I am using it to develop an expo app with a coding agent in a tmux session. The expo dev client is on my phone and connected to metro via Tailscale. I can talk to it while taking a walk and watch the app change live on my ph… (id 13846938333, 5★, de)

> Works well for Claude and tmux — I have been working on this app all day long with iPad and iPhone and so far so good. I tweaked tmux a little bit to be more compact and now it's perfect. In a day I used more than 20 minutes of the voice transcription and it looks like I only have 60 minutes per month. I would need … (id 13910552782, 5★, us)

## moshi-hook 与各 agent 的集成、给 agent 的 setup skill

称赞 4，请求/抱怨 4。

> Great App — Really solid, integration made easy via the skills, works like charm with tmux. Really really good work. I just hope for a bit more icon variety (the glowing green eyes may be too much for me! can I just have the mouth? or nose as an option!? ) (id 14059808381, 5★, jp)

> codex/opencode hook is broken， noone fix — moshi hook repo (id 13987248917, 1★, us)

## Diff 查看与文件浏览/上传下载

称赞 3，请求/抱怨 3。

> 不错但价格不合适 — 不是我想白嫖，我把免费的hook，jumpto，diff，tmux功能都用高了，但这订阅价格只能说不坑穷人 (id 14387906320, 3★, cn)

> Awesome job — I love the work that you guys are doing. Please fix the diff / folder navigation UI it is ugly and awful (id 14395627282, 5★, us)

## agent 完成/需要介入时推送通知

称赞 3，请求/抱怨 2。

> Great app! — Great app for remote machine agent usage from mobile phone. Well thought out design and features. Works out of the box with Herdr. Push notifications work flawlessly. Great support over email! (id 14601274671, 5★, us)

> Needs improvements — The app is still buggy. 1. When I try to disable notifications which feel annoying sometimes, the app is not letting me do and still shows enabled even I have disabled and also getting in-app notifications which is ki d of annoying when you are reading the terminal and suddenly a notification ap… (id 14165326392, 2★, gb)

## 主题、字体、图标等外观自定义

称赞 2，请求/抱怨 3。

> Where have you been all my life, Moshi?! — I spend a lot of time connecting to my home lab and cloud servers from my iPhone. I manage running containers, packages on the host, etc. Over the past 18 months, my usage has skyrocketed thanks to Claude Code, which allows me to make progress on my first-party apps and ope… (id 14098128643, 5★, us)

> The best but one thing — Add cool themes/colors (id 14627023987, 5★, us)

## 一眼看到各 agent 在做什么（活动卡片、进度）

称赞 2，请求/抱怨 2。

> thank goodness for Moshi — I was designing and doing mock-ups for my dream terminal application. It would present tmux and herdr sessions, panes, and windows. It would let me easily tail agent outputs and respond to requests. It would give me a familiar hands-on terminal for one-handed operation. I spent a couple of… (id 14643095813, 5★, us)

> Essential Claude Companion — After getting frustrated with the Claude Code Remote sessions constantly disconnecting / dropping I was looking into alternatives and was delighted to find this app. Appreciate the constant updates, smooth interface and painless way to work remotely with Claude Code. My only wish: the ch… (id 14058409213, 5★, us)

## 图片粘贴/附件

称赞 0，请求/抱怨 4。

> 非常好用的终端 — 粘贴图片似乎有点问题，粘贴完后光标会失去焦点，没有办法进行输入。我现在的解决方法是打开web浏览然后关闭，光笔就能恢复焦点。还有就是上传文件目前还没有搞明白到底上传到哪里了。 (id 14292861440, 4★, us)

> Straightforward & Empowering — Free tier actually let the app prove its worth, to help me know I wanted to buy. Bugs and glitches for sure with some features like image attachments being worst offender in my experience. Dev is shipping a lot of improvements quickly. I think it’s a nice extensible product for trying … (id 14431114859, 5★, ca)

## 手机上批准权限请求 / 收件箱（inbox）

称赞 1，请求/抱怨 2。两条抱怨都说人在电脑前时批准请求仍只发到手机。

> thank goodness for Moshi — I was designing and doing mock-ups for my dream terminal application. It would present tmux and herdr sessions, panes, and windows. It would let me easily tail agent outputs and respond to requests. It would give me a familiar hands-on terminal for one-handed operation. I spent a couple of… (id 14643095813, 5★, us)

> 대체로좋으나 아직 좀 더 업데이트가 필요함 — 승인의 경우 pc를 사용하고있다면 pc에서 해야지 계속 모바일로만옴. (id 14026480803, 4★, kr)

## 隐私（数据是否经过 Moshi 服务器）

称赞 1，请求/抱怨 2。

> Fantastic application — EDIT: Onboarding documentation has massively improved and removed friction. Responsive developer, extremely high quality app. Worth the price 100%. Very fast and active development with measurable improvements every few days. Tried the free plan as a POC and worked well so I paid the monthly … (id 14112930590, 5★, gb)

> Useless scum — “Privacy First” — until you read the documentation. When I tested the app, I discovered that moshi-hook was designed to send snippets of prompts, agent responses, approval commands, and project metadata to the developer’s servers. This deserves a clear warning during setup, not a documentation hunt fo… (id 14705328584, 1★, us)

## 用量/限额小组件、上下文百分比

称赞 1，请求/抱怨 2。14488820113 是上下文百分比算错、当天修好的反馈，记为抱怨。

> 非常好用 — 已经购买支持了，还有用量小组件可以看，很方便 希望用量能支持一下Google，a/被封了只能用g➕codex了 (id 14700229575, 5★, cn)

> 工作流无缝衔接，Chat View 越做越好 — 4 月初装上，试了一天就把月付换成了年付，现在是我手机上开得最勤的 App。 SSH / Mosh 连到自己的机器，tmux 会话该在哪还在哪。网络切换、锁屏再回来，会话都还在，不用重连也不用手动 attach。 Chat View 最近进步很大，易用性和性能都上了一个台阶。现在盯 agent 干到哪、要不要介入，基本都在这个界面里完成，不用再去翻终端原始输出。 作者迭代效率非常高。反馈过一个 Opus 5 上下文百分比算错 5 倍的问题，当天就回信并发版本修好了，还顺带推进了改进建议。 (id 14488820113, 5★, cn)
