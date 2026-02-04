import Parser from 'rss-parser';

const parser = new Parser({
  headers: {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/rss+xml, application/xml, text/xml; q=0.1',
  }
});

async function testFeed(url) {
  console.log(`Testing feed: ${url}`);
  try {
    const feed = await parser.parseURL(url);
    console.log(`✅ Success! Found ${feed.items.length} items.`);
    console.log(`Title: ${feed.title}`);
    if (feed.items.length > 0) {
        console.log(`Latest item: ${feed.items[0].title}`);
    }
  } catch (err) {
    console.error(`❌ Failed: ${err.message}`);
    // console.error(err);
  }
  console.log('---');
}

async function main() {
  await testFeed('https://a16z.com/feed/');
  await testFeed('https://www.sequoiacap.com/feed');
  await testFeed('https://news.ycombinator.com/rss');
  await testFeed('https://www.accel.com/feed');
}

main();
