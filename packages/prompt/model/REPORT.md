# How the model reads

Written by `npm run report`. Do not edit.

| Sentences the model never saw | How many | Rules | Model |
| --- | --- | --- | --- |
| 18 actions and none, 9 languages | 820 | 301 | 793 |
| The messages of the first experiment, 12 actions | 180 | 46 | 176 |

The model learned from 16102 sentences. `src/model.js` is 89.1 KB with gzip.

Claude wrote every sentence: Sonnet the training, Opus the test. A person types other things, so expect less on real prompts.

## By action

`none` is a request that no action serves. It gets the fallback.

| Action | Sentences | Rules | Model | Model, share right |
| --- | --- | --- | --- | --- |
| screenshot | 41 | 12 | 39 | 95.1% |
| animated | 41 | 18 | 41 | 100.0% |
| pdf | 41 | 29 | 40 | 97.6% |
| markdown | 41 | 4 | 39 | 95.1% |
| text | 41 | 5 | 40 | 97.6% |
| html | 41 | 32 | 40 | 97.6% |
| metadata | 41 | 22 | 39 | 95.1% |
| preview | 41 | 7 | 41 | 100.0% |
| embed | 41 | 14 | 41 | 100.0% |
| brand | 41 | 22 | 38 | 92.7% |
| video | 41 | 23 | 40 | 97.6% |
| audio | 41 | 22 | 40 | 97.6% |
| extract | 41 | 11 | 38 | 92.7% |
| technologies | 41 | 3 | 39 | 95.1% |
| lighthouse | 41 | 17 | 41 | 100.0% |
| sitemap | 41 | 2 | 41 | 100.0% |
| function | 41 | 8 | 41 | 100.0% |
| search | 82 | 9 | 81 | 98.8% |
| none | 41 | 41 | 34 | 82.9% |

## By language

| Language | Sentences | Rules | Model | Model, share right |
| --- | --- | --- | --- | --- |
| German | 80 | 27 | 79 | 98.8% |
| English | 180 | 100 | 180 | 100.0% |
| Spanish | 80 | 27 | 79 | 98.8% |
| French | 80 | 29 | 77 | 96.3% |
| Hindi | 80 | 29 | 71 | 88.8% |
| Italian | 80 | 28 | 77 | 96.3% |
| Japanese | 80 | 16 | 76 | 95.0% |
| Portuguese | 80 | 27 | 80 | 100.0% |
| Chinese | 80 | 18 | 74 | 92.5% |

## How sure it is

Of the sentences where it chose an action:

| Confidence from | Share of sentences | Share right |
| --- | --- | --- |
| 0 | 100.0% | 96.6% |
| 0.3 | 94.1% | 98.9% |
| 0.4 | 90.3% | 99.3% |
| 0.5 | 86.8% | 99.4% |
| 0.6 | 79.4% | 99.7% |
| 0.7 | 71.0% | 100.0% |
| 0.8 | 59.5% | 100.0% |
| 0.9 | 41.5% | 100.0% |

## What it got wrong

| Sentence | Is | Read as | Confidence |
| --- | --- | --- | --- |
| yo was kostet der sneaker grad auf sohlenwerk.shop/p/retro-90 und gibts den noch in 43?? | extract | search | 0.62 |
| Sería ideal que alguien me avisara cada vez que cambie algo en https://becasuniversia.pe/convocatorias | none | search | 0.50 |
| jveux une tof de la page entière, du haut jusqu'en bas | screenshot | animated | 0.21 |
| Un collègue m'assure que velos-cargo-nantes.fr est hébergé chez OVH, j'aimerais bien en avoir la confirmation. | technologies | audio | 0.12 |
| Dès que le contenu de https://billets-festivaldune.com/pass-3-jours change, j'aimerais bien être prévenu | none | markdown | 0.39 |
| मुझे देखना था कि मोबाइल पर rangoliprints.in/diwali कैसा दिखता है, बस एक तस्वीर मिल जाती तो अच्छा रहता | screenshot | search | 0.24 |
| मुझे समझ नहीं आ रहा कि naukriniyam.org/notice-period के हिसाब से नोटिस कितने दिन का देना होता है | markdown | search | 0.54 |
| देखना था कि rangolidesigns.in/gallery के पीछे का एचटीएमएल कैसा लिखा हुआ है | html | preview | 0.27 |
| मुझे ऑफिस में कागज़ पर दिखाना है, तो wikipedia.org/wiki/Taj_Mahal का प्रिंट वाला वर्ज़न मिल जाए तो अच्छा रहेगा | pdf | search | 0.22 |
| यार ये कौनसा फॉन्ट यूज़ किया है https://studiotarang.design पे, मस्त लग रहा है | brand | search | 0.22 |
| soch raha tha ki apni site ka look bhi waisa hi rakhun, to pata chal jata ki dukaanwala.in/home pe kaun se color codes lage hain | brand | search | 0.28 |
| इस वेबसाइट का फेविकॉन चाहिए | brand | sitemap | 0.25 |
| अरे यार instagram.com पे मेरा अकाउंट डिलीट करवा दे प्लीज़ | none | preview | 0.13 |
| नमस्ते भाई, क्या हाल चाल है आज | none | search | 0.34 |
| Su cucinadicasa.tv/ricette/tiramisu c'è un filmato che mi piacerebbe avere sul computer per guardarlo offline | video | audio | 0.62 |
| Non sono sicuro che i tag Open Graph di blog.viaggiarelento.eu/puglia-in-bici siano compilati bene, vorrei vederne i valori | metadata | search | 0.41 |
| Mi servirebbe sapere se il tavolo in rovere su casanordica.it/tavoli/rovere-180 risulta ancora in magazzino e a che prezzo | extract | search | 0.31 |
| 動画から音だけ取り出せたりしますか | audio | pdf | 0.14 |
| 英語が苦手なので、greenfieldjournal.org/climate-report の内容を日本語で読めると助かるのですが | markdown | pdf | 0.26 |
| おつかれ〜、今日めっちゃ寒くない？ | none | search | 0.13 |
| 膝が痛いときでも続けられる運動があれば知りたいのですが | search | audio | 0.13 |
| https://muyudiary.net/p/8841 只要字！！標籤排版啥的统统扔掉，谢啦 | text | search | 0.19 |
| 做SEO的同事问我 www.beihaitravel.net 的关键词和页面描述写的是什么，我答不上来 | metadata | sitemap | 0.22 |
| 我们打算做个跟 www.feiyuxueyuan.cn/courses 差不多的站，想先了解下人家的技术栈和服务器托管在哪 | technologies | search | 0.29 |
| 想知道 muyujiaju.cn/sofa/1092 上面那款沙发买家都打了几颗星、评论有多少条 | extract | search | 0.24 |
| 帮我登陆 https://mail.beichenyun.com 看看有木有新邮件 | none | video | 0.12 |
| 如果 chenxijob.cn 的招聘页有更新,希望能第一时间通知到我 | none | html | 0.09 |
