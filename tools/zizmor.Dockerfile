# zizmor, which the workflow Tests runs on the workflows for the ways a workflow gets
# attacked, pinned by its tag and its digest. Nothing builds this file: the workflow
# takes the image of its FROM, which Dependabot keeps current with a pull request.
FROM ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516
