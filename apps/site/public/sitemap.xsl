<?xml version="1.0" encoding="UTF-8"?>
<!-- Copyright (c) The Conn3x Authors -->
<!-- SPDX-License-Identifier: MPL-2.0 -->
<!-- Renders /sitemap.xml and its section sitemaps as a table in a browser.
     Crawlers read the XML and ignore this. XSLT 1.0, which is all browsers
     run. No inline styles or scripts, for the site's CSP: sitemap.css
     comes from the same origin. -->
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9"
  exclude-result-prefixes="s">
  <xsl:output method="html" encoding="UTF-8" doctype-system="about:legacy-compat"/>

  <xsl:template match="/">
    <xsl:variable name="index" select="boolean(s:sitemapindex)"/>
    <xsl:variable name="count" select="count(s:sitemapindex/s:sitemap | s:urlset/s:url)"/>
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:choose><xsl:when test="$index">XML Sitemap Index</xsl:when><xsl:otherwise>XML Sitemap</xsl:otherwise></xsl:choose></title>
        <link rel="stylesheet" href="/sitemap.css"/>
      </head>
      <body>
        <main>
          <xsl:choose>
            <xsl:when test="$index">
              <h1>XML Sitemap Index</h1>
              <p>This is a sitemap index, a list of <a href="https://www.sitemaps.org/">XML sitemaps</a> for search engines. It holds <xsl:value-of select="$count"/> sitemap<xsl:if test="$count != 1">s</xsl:if>.</p>
            </xsl:when>
            <xsl:otherwise>
              <h1>XML Sitemap</h1>
              <p>This is an <a href="https://www.sitemaps.org/">XML sitemap</a>, the list of pages this site gives search engines. It holds <xsl:value-of select="$count"/> URL<xsl:if test="$count != 1">s</xsl:if>.</p>
            </xsl:otherwise>
          </xsl:choose>
          <table>
            <thead>
              <tr><th>URL</th><th class="date">Last Modified</th></tr>
            </thead>
            <tbody>
              <xsl:for-each select="s:sitemapindex/s:sitemap | s:urlset/s:url">
                <tr>
                  <td><a href="{s:loc}"><xsl:value-of select="s:loc"/></a></td>
                  <td class="date">
                    <xsl:value-of select="substring(s:lastmod, 1, 10)"/>
                    <xsl:if test="string-length(s:lastmod) &gt; 10">
                      <xsl:text> </xsl:text>
                      <xsl:value-of select="substring(s:lastmod, 12, 5)"/>
                    </xsl:if>
                  </td>
                </tr>
              </xsl:for-each>
            </tbody>
          </table>
        </main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
