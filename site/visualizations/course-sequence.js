// Teaching order lives in content/course-plan.json; scripts/lib/course-map.mjs derives the subject map from it and
// scripts/build-sequence.mjs writes it into the pages (and into course-plan.js for the review page).
// This file keeps the header and Study tools configuration.
/** Shared navigation, generated into every published page. */
export const courseNavigation = {
 brand:'ENEE 630 / Learning Lab',home:'index.html',source:'https://github.com/RHHanson-UMD/ENEE-630',
 primary:[{label:'Topics',href:'index.html#topics'},{label:'Study guide',href:'study-guide.html'},{label:'Resources',href:'resources.html'},{label:'Search',href:'search.html'}],
 tools:[{label:'Mixed review',href:'review.html'},{label:'Reference sheet',href:'reference.html'},{label:'Mastery checks',href:'mastery.html'}],
};
